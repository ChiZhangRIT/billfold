// @ts-check
// 银行账户和公开存款产品（src/data/deposits.js）：连着的产品、候选（只按账户写的银行列出来，不自动连）、能不能「跟随官方利率」、账户页显示哪个利率。
// 两个利率分开：apy 是自己确认过的这个账户的利率；官方参考 APY 是资料库照官网写的（哪天看到、官网写的生效日期、条件、出处），默认只拿来对照、不盖掉自己的。
// 选了「跟随官方利率」也只在资料能可靠对应时才算（不是定存、不是促销、没有分档和别的条件、官方利率核对过）；跟随是算出来的，不写进 apy——
// 资料库改了、跟随不了了，自己记的还在，页面说为什么跟随不了。规则见 docs/DATA_MODEL.md「accounts」。
import { deposit, allDeposits, sharedCheck } from './catalog.js';
import { isDay } from './days.js';
import { normName } from './store.js';
import { str } from './util.js';

/** @typedef {import('../data/deposits.js').Deposit} Deposit */
/** @typedef {import('./store.js').Account} Account */
/**
 * 跟随不了的原因：unlinked 没连公开产品；cd 定存（利率锁定）；none 官方利率还没核对；unclear 核对过、但官网的数没确认下来（核对有缺口、没成功）；
 * promo 促销利率；tiers 分档（不知道在哪一档）；cond 有条件（直接存款、会员、地区、新老客户）
 * @typedef {'' | 'unlinked' | 'cd' | 'none' | 'unclear' | 'promo' | 'tiers' | 'cond' | 'family' | 'region'} FollowBlock
 */

/** 账户连着的公开产品；没连、资料库里没有 → null @param {Partial<Account> | null | undefined} acc @returns {Deposit | null} */
export const depositOf = acc => (acc && str(acc.product) ? deposit(str(acc.product)) : null);

/** 地区必须明确选；未知地区不回退。 @param {Partial<Account> | null | undefined} acc @param {Deposit | null} [dep] @returns {import('../data/deposits.js').PubApy | null} */
export const referenceApy = (acc, dep = depositOf(acc)) => dep?.regions?.length
  ? dep.regions.find(r => r.key === str(acc?.rateRegion))?.apy || null : dep?.apy || null;

/**
 * 能不能跟随官方利率（编辑页的勾选框、账户页都用这一个）
 * @param {Partial<Account> | null | undefined} acc @param {Deposit | null} [dep] @returns {{ ok: boolean, why: FollowBlock }}
 */
export function followable(acc, dep = depositOf(acc)) {
  if (!dep) return { ok: false, why: 'unlinked' };
  if (dep.family) return { ok: false, why: 'family' };
  if (dep.regions?.length && !dep.regions.some(r => r.key === str(acc?.rateRegion))) return { ok: false, why: 'region' };
  if (dep.kind === 'cd' || (acc && acc.kind === 'cd')) return { ok: false, why: 'cd' };
  const a = referenceApy(acc, dep);
  const check = sharedCheck('deposit:' + dep.id);
  // 核对过（这个产品有核对记录，或者资料库写了哪天在官网看到）还是没有：没确认下来不能说成「还没核对」
  const tried = !!(check && isDay(check.at)) || !!(a && isDay(a.seen));
  if (!a || !Number.isFinite(a.value) || a.value === null || a.value < 0 || !isDay(a.seen) || !/^https:\/\//.test(a.src)) return { ok: false, why: tried ? 'unclear' : 'none' };
  if (a.promo) return { ok: false, why: 'promo' };
  if (Array.isArray(a.tiers) && a.tiers.length) return { ok: false, why: 'tiers' };
  if (a.uniform !== true) return { ok: false, why: 'cond' };
  // 有数值不等于核对过：最近一轮有缺口或失败时先退回个人利率，不能用旧的成功日期替新利率背书。
  if (!check || check.result !== 'ok' || check.ok !== a.seen || check.at !== a.seen || (check.open || []).length) return { ok: false, why: check && isDay(check.at) ? 'unclear' : 'none' };
  return { ok: true, why: '' };
}

/**
 * 账户页「账户利率」那一格：选了跟随、而且能跟随 → 官方的数和官网看到的日子（follow）；不然自己记的 apy / apyAt。
 * blocked：选了跟随、但现在跟随不了的原因（页面照实说，照旧显示自己记的）
 * @param {Partial<Account>} acc @param {Deposit | null} [dep] @returns {{ value: number | null, at: string, follow: boolean, blocked: FollowBlock }}
 */
export function accountRate(acc, dep = depositOf(acc)) {
  const f = followable(acc, dep);
  const a = referenceApy(acc, dep);
  if (acc.rateFollow === true && f.ok && a && typeof a.value === 'number') return { value: a.value, at: a.seen, follow: true, blocked: '' };
  return { value: typeof acc.apy === 'number' ? acc.apy : null, at: str(acc.apyAt), follow: false, blocked: acc.rateFollow === true ? f.why : '' };
}

/**
 * 账户页、列表的利率怎么写（列表和详情都从这里拿，数一样）：
 *   rate      accountRate 的结果（有效的利率：跟随而且能跟随的是官方的，不然自己记的）
 *   official  连着的产品官网的利率：{ value, seen, from, cond, tiers, promo, src }；没连、资料库没写数 → null
 *   same      没跟随、自己记的和官网的一样（详情页写一句「和官网一样」，不再另写一遍数）
 *   showValue 详情页「官方参考 APY」那一格要不要写数：跟随着（上面就是这个数）、或者一样的不重复写；不一样的留着对照
 *   mine      跟随着官网、自己记的数又和官网不一样：{ value, at }（详情页在利率下面另写一句，对照不丢）；别的是 null
 * 分档、促销、条件、生效日期不管跟不跟随都照写（它们决定这个利率适不适用）
 * @param {Partial<Account>} acc
 */
export function rateCompare(acc) {
  const dep = depositOf(acc);
  const rate = accountRate(acc, dep);
  const ref = referenceApy(acc, dep);
  const a = ref && typeof ref.value === 'number' && Number.isFinite(ref.value) ? ref : null;
  const official = a ? { value: /** @type {number} */ (a.value), seen: str(a.seen), from: str(a.from), cond: a.cond || null, tiers: Array.isArray(a.tiers) ? a.tiers : [], promo: !!a.promo, src: str(a.src) } : null;
  const same = !!official && !rate.follow && typeof rate.value === 'number' && rate.value === official.value;
  const mine = rate.follow && typeof acc.apy === 'number' && Number.isFinite(acc.apy) && acc.apy !== rate.value ? { value: acc.apy, at: str(acc.apyAt) } : null;
  return { rate, official, same, showValue: !!official && !rate.follow && !same, mine };
}

/**
 * 候选：账户「银行」那一格写着某个产品的 match 字样（整个词，大小写、全角半角不管）→ 列出来，类型一样的在前、再按名字。
 * 只是候选，不自动连（同一家银行有好几个产品）；已经连了的没有候选
 * @param {Partial<Account> | null | undefined} acc @param {readonly Deposit[]} [list] @returns {Deposit[]}
 */
export function depositCandidates(acc, list = allDeposits()) {
  if (!acc || str(acc.product)) return [];
  const hay = ' ' + normName(str(acc.bank)).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
  if (!hay.trim()) return [];
  const words = (/** @type {string} */ m) => ' ' + normName(m).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  return list.filter(d => d.match.some(m => hay.includes(words(m))))
    .sort((a, b) => (a.kind === acc.kind ? 0 : 1) - (b.kind === acc.kind ? 0 : 1) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
