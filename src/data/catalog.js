// @ts-check
// 内置资料合在一起（格式、改资料的规矩、每月核对见 docs/CATALOG.md）。页面不直接读这里，经过 core/catalog.js。
import { CARDS as AMEX } from './cards-amex.js';
import { CARDS as CHASE } from './cards-chase.js';
import { CARDS as CITI } from './cards-citi-capone.js';
import { CARDS as OTHER } from './cards-other.js';
import { ISSUERS } from './issuers.js';
import { PROGRAMS } from './programs.js';
import { CATEGORIES, QUICK_CATS } from './categories.js';
import { CHECKS, SHARED_CHECKS } from './checks.js';
import { COVERAGE } from './coverage.js';
import { DEPOSITS } from './deposits.js';
import { MERCHANTS } from './merchants.js';

export { ISSUERS, PROGRAMS, CATEGORIES, QUICK_CATS, COVERAGE, SHARED_CHECKS, DEPOSITS, MERCHANTS };

/** 资料最后一次改的日期：改了任何一张卡、积分、发卡行就改成那天（关于里显示、每月核对时更新） */
export const CATALOG_VERSION = '2026-12-25';

/** @typedef {import('./l.js').Text} Text */
/**
 * prior：写在最早那一条（有 from）上——在这以前也有这项福利，只是旧条款没核实、资料库没写（个人 Platinum 2025-09-18 以前的酒店、数字娱乐额度）。
 * 这天以前记的用量不算进哪一期（不倒填现在的额度），但页面不说「日期填错了、可以删掉」：照样留着、算进当年回报
 * @typedef {{ key: string, name: Text | string, value?: number, count?: number, values?: Readonly<Record<string, number>>,
 *   period: import('../core/store.js').Period, from?: string, until?: string, prior?: boolean, note?: Text | string, enroll?: boolean, worth?: number, afterAnniv?: boolean, voucher?: boolean,
 *   who?: 'all' | 'cohort' | 'promo' | 'targeted' | 'qualify', cond?: Text | string, confirm?: 'period', opened?: { from?: string, until?: string }, src?: readonly string[],
 *   holder?: 'primary' | 'account' | 'each', optGroup?: string, receipt?: boolean }} BenefitDef
 * who：谁有这个福利（默认 all：所有符合条件的持卡人都有）；cohort 某一批开户 / 升级的才有；promo 限时活动；targeted 个人定向 offer；qualify 满足条件才有（续卡以后、订过合格住宿以后……，cond 写清条件）。
 * confirm: 'period'：资格每一期重新算（每年订一次合格住宿才解锁），确认只算那一期、下一期要重新确认（core/benefits.js 的 optKeyFor）。
 * 不是 all 的要用户在卡片页确认「我的卡有」才追踪（core/benefits.js）。cond 资格条件（给人看的一句）；opened 那一批的开户日期范围（只用来提示）；
 * src 这一条的出处（官网条款优先）。voucher：按张数的福利是一张张的券（免费房晚、同伴票、休息室通行证：每张有自己的到期日，core/vouchers.js 一张张记）
 */
/** @typedef {{ fee: number, until: string }} FeeWas 以前的年费：until 那天为止是这个数 */
/**
 * 消费达标（core/goals.js）：消费达到门槛才给的奖励，不是要花掉的额度。key 稳定（个人进度记在卡的 goals 里，按它认）。
 * steps 几个固定门槛（rewards 和它一一对应，每一期从头算）；every 每满多少给一次 reward（不会「全部完成」）；deposit 不用消费、每期自动给的（只记到没到账）。
 * period：year 自然年、cardYear 持卡年度、statementYear 账单年度估算、month 自然月、statusYear AA 的 3 月资格年、open 条款没写累计从什么时候重新算（按用户填的起点和累计，不自动清零）。
 * basis: 'loyaltyPoints' 表示门槛与累计是实际 LP（兼容存于 spent），不使用美元输入或格式；不写则按美元消费。
 * kind 奖励是什么：eliteNight 定级房晚（会籍资格，不是房券）、freeNight 免费房券（发下来以后在券里一张张记）、status 会籍、points 积分、credit 额度。
 * holder：primary 只算主卡人、account 整个账户（含附属卡）的消费；不写 = 条款没说
 * @typedef {{ key: string, name: Text, kind: 'eliteNight' | 'freeNight' | 'status' | 'points' | 'credit' | 'choice' | 'earn', period: 'year' | 'cardYear' | 'statementYear' | 'month' | 'open' | 'statusYear', basis?: 'loyaltyPoints',
 *   steps?: readonly number[], rewards?: readonly Text[], every?: number, reward?: Text, deposit?: boolean, holder?: 'primary' | 'account',
 *   from?: string, until?: string, note?: Text, src?: readonly string[], receiptKey?: string }} Goal
 */
/**
 * @typedef {{ to: string, announced: string, expected?: Text | string, effective: string, src: readonly string[] }} Transition
 * 换发卡行 / 换银行：to 换成哪家（法律上的名字）；announced 正式公告的日子；expected 公告说的预计时间（给人看的一句，不是日子）；
 * effective 实际生效的日子——只照正式出处写，'' = 还没生效：**预计的时间到了也不算换了**（core/catalog.js 的 productBank 只认 effective）；src 公告、说明的出处
 */
/** @typedef {{ date: string, what: Text | string }} CatalogChange 资料变动：哪天、改了什么（年费、福利、攒点、兑换的重要变化，卡片页列出来） */
/**
 * @typedef {{ usd: number, per: 'month' | 'quarter' | 'year' | 'cardYear' | 'statementYear', key?: string }} EarnLimit
 * 上限：每月 / 季 / 自然年 / 卡年 / 账单年度 usd 美元以内（超过的按下一条，多半是基础倍数）；几条规则共用一个上限的写同一个 key（不写 = 这条规则的 key）。
 * 账单年度（statementYear）：奖励协议按账单周期算的「一年」，起止 App 算不出来，用户照账单填（core/earn.js）；不要拿卡年、自然年代替
 */
/**
 * @typedef {{ kind: 'rotating' | 'choice', per: 'month' | 'quarter' | 'year', n?: number, from?: readonly string[], also?: Readonly<Record<string, readonly string[]>>,
 *   activate?: boolean, keep?: boolean }} EarnPick
 * 每期的类别由用户填的（cats 是空的）：rotating 发卡行每期轮换（用户照着日历填）、choice 自己选；per 多久一期（keep 的是多久能改一次）；
 * n 最多选几类；from 能选哪些（不写 = 都能选）；also 选了某一类也算的别的类别（发卡行的一个选项含好几类：「加油和电动车充电」）；
 * activate 每期要激活（已激活才算）；keep 选了一直算到改（不写 = 每期要重新选，不沿用上一期）
 */
/**
 * portalFor：发卡行旅行网站上只对这几种旅行的倍数（cats 写 portal、portal: true；Amex Gold 预付酒店 5x 写 ['hotels']、预付租车 2x 写 ['carRental']），
 * 「发卡行旅行网站」这一类里只写「满足条件可得」、不排名，那几类下面写「在指定渠道订可得」——不把整个旅行网站都算成同一个倍数
 * @typedef {{ rate: number, cats: readonly string[], note?: Text | string, cap?: Text | string, portal?: boolean, portalFor?: readonly string[], cond?: boolean,
 *   key?: string, limit?: EarnLimit, pick?: EarnPick, pay?: 'applePay', from?: string, until?: string, src?: readonly string[] }} EarnRule
 * portal：只在指定渠道（发卡行旅行网站、aa.com 订酒店……）才有；cond：有条件的倍数（每期花得最多的一类、某几个晚上），「用哪张卡」写「满足条件可得」不拿去排名；
 * key：用户的数据记着它的（pick、limit 的规则要写，一张卡里不重复，永远不改）；limit 结构化的上限（cap 是给人看的那句）；pick 每期自己填的类别；
 * pay：要用这种付款方式才有（'applePay'：Apple Card 的 2%）：「用哪张卡」按类别比时照旧算上；查商家时按选的付款方式看，不知道就当成没有、写「用 Apple Pay 可得」；
 * Apple Pay 不改变卡组织（商家只收 Visa 的，Mastercard 用 Apple Pay 付也不行）。src 这一条的出处（奖励协议、条款页）
 */
/**
 * @typedef {{ id: string, issuer: string, name: string, short: string, nick?: Text, aliases?: readonly string[], formerly?: readonly string[], network: 'visa' | 'mastercard' | 'amex' | 'discover' | null,
 *   store?: { merchant: string, inStore: boolean, online: boolean },
 *   kind: 'personal' | 'business', report524?: boolean, fee: number | null, program: string, face: readonly [string, string],
 *   earn: readonly EarnRule[], benefits: readonly BenefitDef[], goals?: readonly Goal[], perks: readonly (Text | string | import('./l.js').KindedPerk)[], tips?: readonly (Text | string)[], timed?: readonly { text: Text, until: string }[],
 *   fees?: readonly FeeWas[], changes?: readonly CatalogChange[],
 *   bank?: string, transitions?: readonly Transition[], pending?: readonly { on: string, text: Text }[],
 *   sources: readonly string[], verified: string, check?: import('./checks.js').Check | null, asOf: string }} Product
 * network：卡组织；没确认的写 null（不凑成 Visa / Mastercard：受理限制按它判断）。fee：现行年费；没确认的写 null（不凑成 0：列表、年费合计、回报都不把它当 0）。
 * store：商店卡（只在这一家用：merchant 商家的键，inStore 店内能用，online 网上能用）：「用哪张卡」只在这家商家推荐它，别的类别、商家都不排；
 * 怎么攒点没确认的商店卡 earn 可以是空的、program 写 ''（不进推荐）。
 * fees：以前的年费（按 until 从早到晚）：关掉的卡、跟着资料库的卡按那时的年费算，不跟着今天的变。
 * bank：现在的发卡银行（法律上的名字，照官网、协议写；没核对过的不写，页面就不写这一行）；transitions：换发卡行的记录（公告、预计、实际生效分开）
 * pending：会影响现在怎么用的待确认（on 是 benefit:<key> / earn:<key 或序号> / perk:<序号> / perks，text 一句话说缺什么），卡片页写在那一项旁边；
 * 历史调整日期、官方清单对照这类内部核对信息不写在这里
 */

/**
 * 核对的结果另外存在 checks.js（工具写的）：verified 是最近一次完整核对成功的日子（没成功过是 ''），check 是最近一次核对（没核对过 → null）。
 * 卡片资料里不手写 verified：只核对了一部分、网页打不开的不能写成「已核对」
 * @param {any} c @returns {Product}
 */
const withCheck = c => ({ ...c, verified: (CHECKS[c.id] && CHECKS[c.id].ok) || '', check: CHECKS[c.id] || null });

/** 全部的卡：按发卡行的名字、卡的短名排（选卡面板里就是这个顺序） @type {readonly Product[]} */
export const CARDS = Object.freeze([...AMEX, ...CHASE, ...CITI, ...OTHER].map(withCheck)
  .sort((a, b) => (ISSUERS[a.issuer]?.name || a.issuer).localeCompare(ISSUERS[b.issuer]?.name || b.issuer, 'en') || a.short.localeCompare(b.short, 'en')));
