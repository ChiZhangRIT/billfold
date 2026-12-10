// @ts-check
// 概览的「需要处理」：开卡奖励、年费、开户奖励、offer 附带的权益快结束、关户提醒、提醒，按日期排（过了的在前）。规则见 docs/DATA_MODEL.md「概览的待办」。
// 每一种怎么算从 cards.js、accounts.js 拿（subInfo、nextFee、safeInfo、bonusInfo），这里只管哪些该列、怎么排、页面写字要的东西（vars）。
// vars 里的钱、日期已经写成给人看的样子（钱的写法三种语言一样；日期按传进来的 lang），页面直接 t('ov.item.' + kind, vars)。
import { isDay, dayNum, diffDays, fmtDate } from './days.js';
import { fmtUsd } from './money.js';
import { str } from './util.js';
import { liveCards, isOpen, cardName, cardIssuer, cardFee, subInfo, nextFee, collator, byId, perkInfo } from './cards.js';
import { liveAccounts, accountName, bonusInfo, closeInfo, hasBonus, bonusStage } from './accounts.js';
import { normalizeSub, normalizeAccBonus } from './store.js';
import { reviewItems } from './review.js';

/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {import('./store.js').Account} Account */

/** 待办的种类；同一天的按这个顺序（review 永远在最后：它是「去复核页看 N 项」那一行） */
export const ITEM_KINDS = /** @type {const} */ (['subMissed', 'sub', 'subAsk', 'fee', 'accLate', 'accBonus', 'perk', 'safe', 'reminder', 'review']);
/** @typedef {typeof ITEM_KINDS[number]} ItemKind */
/** 年费几天以内要扣就列 */
export const FEE_WITHIN = 45;
/** 开卡奖励过了截止、开户奖励（不是「等待奖励入账」的账户）过了达标截止，几天以内还列着 */
export const MISSED_WITHIN = 30;
/** 关户提醒：已知持有期里最晚的那天前后几天列（快到了、到了不久：过了 30 天还没关，多半是不打算关了） */
export const SAFE_WITHIN = 30;
/** 提醒提前几天列（过了的一直列到做完） */
export const REMIND_WITHIN = 30;
/** 开户奖励过了预计到账的日子，几天以内还列着 */
export const LATE_WITHIN = 60;
/** offer 附带的权益（首年翻倍、前几个月多给）最后一天前几天列 */
export const PERK_WITHIN = 30;

/**
 * @typedef {{ kind: ItemKind, col: 'cards' | 'accounts' | 'review', id: string, key?: string, date: string, days: number | null, vars: Record<string, any> }} ActionItem
 * col / id：点了去哪张卡、哪个账户（review 去复核页，id 是 ''）；key：提醒的 key（只有 reminder 有，页面「做完了」用）；
 * date：这一项的日子（'YYYY-MM-DD'；等入账的开户奖励、没写截止的开卡奖励是 ''，排在最后）；days = date − 今天（过了是负数；没有日子 → null）。
 * vars（页面写字用，都有 name、date（写好的日期，不是今年的带年份；没有是 ''）、days、n（|days|，没有日子是 null））：
 *   sub        offer、spend、spent、left（钱，写好的；不知道要花多少是 ''）、qualified（明确记了已达标，等奖励到账）、met（已经花够了：以前的记录当成等到账；
 *              明确选了「未达标」的只说花够了、照样写截止）、explicit（明确选过进度）、est（截止日是按开卡日期估的）
 *   subMissed  offer、spend、spent、left、met
 *   subAsk     offer、need（'openDate' 缺开卡日期 / 'date' 条件写的是从批准、激活、账单日起算，截止日要自己填）：算不出截止日（没有日子，排在最后）
 *   fee        fee（钱，写好的）
 *   accBonus   amount（钱，写好的；没写是 ''）、req（要求，原样）、stage（meet 在达标期限里 / pay 过了达标截止、等预计到账 / past 过了达标截止、不知道哪天到 / wait 没写截止 /
 *              unmet 明确选了未达标、没有截止，need 说缺不缺开户日期）；
 *              date 是达标截止（pay 时是预计到账的那天，wait 时是 ''）
 *   accLate    amount、req：过了预计到账的日子还没到（date 是预计到账的那天）
 *   perk       perk（权益的名字，自己写的）：offer 附带的权益快结束了（date 是最后一天）
 *   safe       关户提醒（accounts.js 的 closeInfo）：date 是已知持有期里最晚的那天；which 那天是谁的（'own' 自设 / 'terms' 条款 / 'both' 一样）；
 *              terms 条款的持有日子算得出；gap 条款记了、但日子算不出（'noOpen' / 'noLength' / ''）；bonus（'pending' 奖励待到账 / 'unknown' 奖励进度待确认 / ''）；
 *              days ≤ 0 是已知的持有期都满了
 *   reminder   text（提醒写的字，原样）
 *   review     n：在用的卡、账户里要复核的有几项（到账待确认、旧版推断的、笔记里的建议……）；点了去复核页
 */

/** 卡在待办里叫什么：名字 → 发卡行（概览上不留空） @param {Card} c */
const cardLabel = c => cardName(c) || cardIssuer(c);
/** 账户在待办里叫什么：名字 → 银行 @param {Account} a */
const accountLabel = a => accountName(a) || str(a.bank).trim();
/** 钱：$1,234；没有 → '' @param {number | null | undefined} n */
const usd = n => (n == null ? '' : fmtUsd(n));

/**
 * 概览的待办：按日期排（过了的在前，同一天按 ITEM_KINDS 的顺序，再按名字），没有日子的在最后。删掉的卡、账户不列。
 *   sub        在用的卡，开卡奖励进行中（截止那天也算；没写截止的也列，排在最后）
 *   subMissed  在用的卡，开卡奖励过了截止 30 天以内、明确记着还没到账（到账没有不知道的不在这里，在复核里）
 *   subAsk     在用的卡，开卡奖励在期限里、截止日要自己填
 *   fee        在用的卡，年费 45 天以内要扣（今天扣也算，见 cards.js 的 nextFee）
 *   accBonus   没关的账户，开户奖励在等：「等待奖励入账」的一直列（有截止的写截止，没有的是等入账）；正常持有但明确记着还没到的，
 *              只在写了达标截止、而且没过 30 天时列
 *   accLate    没关的账户，过了预计到账的日子 60 天以内还没到
 *   perk       在用的卡、没关的账户，开卡 / 开户 offer 附带的权益 30 天以内结束（按自己的开卡 / 开户日期算的，结束那天也算）
 *   safe       没关的账户，有开户奖励，已知持有期（自设、条款）里最晚的那天 30 天以内要到、或者到了不到 30 天（没有奖励的账户不用赶着关）
 *   reminder   卡、账户（关了的也算）上没做完的提醒，30 天以内要到或者已经过了
 *   review     在用的卡、账户里要复核的（core/review.js）：只一行「N 项要复核」，不一条条列（从 Notion 搬来的老卡、老账户到账没有多半不知道，一条条列就满屏了）
 * @param {State} state @param {string} day @param {string} [lang] vars 里的日期用什么语言写
 * @returns {ActionItem[]}
 */
export function actionItems(state, day, lang = 'zh-Hans') {
  if (!isDay(day)) return [];
  /** @type {ActionItem[]} */
  const out = [];
  /**
   * @param {ItemKind} kind @param {'cards' | 'accounts'} col @param {{ id: string }} rec @param {string} date
   * @param {Record<string, any>} vars @param {string} [key]
   */
  const push = (kind, col, rec, date, vars, key) => {
    const d = isDay(date) ? date : '';
    const days = d ? diffDays(day, d) : null;
    const shown = d ? fmtDate(d, lang, { year: d.slice(0, 4) !== day.slice(0, 4) }) : '';
    out.push({ kind, col, id: rec.id, ...(key ? { key } : {}), date: d, days, vars: { date: shown, days, n: days == null ? null : Math.abs(days), ...vars } });
  };
  /** offer 附带的权益快结束了 @param {Card | Account} rec @param {'cards' | 'accounts'} col @param {string} name @param {any} b 奖励（整理过的） */
  const perks = (rec, col, name, b) => {
    for (const p of perkInfo(b, str(rec.openDate), day)) if (p.left != null && p.left >= 0 && p.left <= PERK_WITHIN) push('perk', col, rec, p.end, { name, perk: p.name }, p.key);
  };
  /** @param {Card | Account} rec @param {'cards' | 'accounts'} col @param {string} name */
  const reminders = (rec, col, name) => {
    for (const r of Array.isArray(rec.reminders) ? rec.reminders : []) {
      if (r.done || !isDay(r.date) || diffDays(day, r.date) > REMIND_WITHIN) continue;
      push('reminder', col, rec, r.date, { name, text: str(r.text) }, r.key);
    }
  };

  for (const c of liveCards(state)) {
    const name = cardLabel(c);
    if (isOpen(c)) {
      const s = subInfo(c, day);
      const subVars = { name, offer: s.offer, spend: usd(s.spend), spent: usd(s.spent || 0), left: usd(s.left), met: s.left === 0, qualified: s.qualified, explicit: s.explicit,
        est: s.byKind === 'est', need: s.need };
      // 明确记了已达标：只等到账，截止日不再催
      if (s.state === 'active' && s.qualified) push('sub', 'cards', c, '', subVars);
      else if (s.state === 'active' && s.byKind === 'ask') push('subAsk', 'cards', c, '', subVars);
      else if (s.state === 'active') push('sub', 'cards', c, s.by, subVars);
      else if (s.state === 'missed' && s.daysLeft != null && s.daysLeft >= -MISSED_WITHIN) push('subMissed', 'cards', c, s.by, subVars);
      const fee = nextFee(c, day);
      if (fee && diffDays(day, fee) <= FEE_WITHIN) push('fee', 'cards', c, fee, { name, fee: usd(cardFee(c)) });
      perks(c, 'cards', name, normalizeSub(c.sub));
    }
    reminders(c, 'cards', name);
  }

  for (const a of liveAccounts(state)) {
    const name = accountLabel(a);
    if (a.status !== 'closed') {
      const b = bonusInfo(a, day);
      const bv = { name, amount: usd(b.amount), req: b.req, payBy: b.payBy ? fmtDate(b.payBy, lang, { year: b.payBy.slice(0, 4) !== day.slice(0, 4) }) : '' };
      if (b.state === 'qualified') push('accBonus', 'accounts', a, '', { ...bv, payBy: '', stage: 'qualified' });
      else if (b.state === 'pending' && (a.status === 'pending' || (b.daysLeft != null && b.daysLeft >= -MISSED_WITHIN))) {
        // 达标后只等实际到账，旧版的预计到账字段不再产生日期或催办。
        // 没有截止：明确选了未达标的说未达标（缺开户日期的另说），别的是等入账
        const stage = b.daysLeft == null ? (bonusStage(a) === 'unmet' ? 'unmet' : 'wait') : b.daysLeft >= 0 ? 'meet' : 'past';
        push('accBonus', 'accounts', a, stage === 'wait' || stage === 'unmet' ? '' : b.by, { ...bv, payBy: '', stage, need: b.need });
      }
      perks(a, 'accounts', name, normalizeAccBonus(a.bonus));
      // 关户提醒：按已知持有期里最晚的那天（自设、条款各算各的），奖励没到账另说；不说「可以关户」
      const ci = closeInfo(a, day);
      const d = ci.last ? diffDays(day, ci.last) : null;
      if (hasBonus(a) && d != null && d <= SAFE_WITHIN && d > -SAFE_WITHIN) {
        const t = ci.terms && ci.terms.date ? ci.terms.date : '';
        const which = t && t === ci.own.date ? 'both' : t && t === ci.last ? 'terms' : 'own';
        push('safe', 'accounts', a, ci.last, { name, which, terms: !!t, gap: ci.gap, bonus: ci.bonus });
      }
    }
    reminders(a, 'accounts', name);
  }

  // 要复核的只一行：数在用的（关了的卡、账户在复核页里另放一组，不催）
  const n = reviewItems(state, day).filter(r => r.open).length;
  if (n) out.push({ kind: 'review', col: 'review', id: '', date: '', days: null, vars: { name: '', date: '', days: null, n } });

  // 没有日子的排在有日子的后面，复核那一行在最后（不用 Infinity：两个 Infinity 相减是 NaN，排序就乱了）
  const rank = (/** @type {ActionItem} */ x) => (x.kind === 'review' ? 2e9 : x.date ? dayNum(x.date) : 1e9);
  return out.sort((a, b) => (rank(a) - rank(b)) || ITEM_KINDS.indexOf(a.kind) - ITEM_KINDS.indexOf(b.kind)
    || collator.compare(a.vars.name, b.vars.name) || byId(a, b) || str(a.key).localeCompare(str(b.key)));
}
