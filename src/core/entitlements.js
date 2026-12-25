// @ts-check
// 完整权益目录：性质、取得条件和当前状态独立。两个页面读取同一份投影，不改旧 key、用量、券或消费进度。
import { product, text, perkText, perkKind } from './catalog.js';
import { benefitDefs, benefitStatus, isVoucherDef, leftTotal, validateExtra } from './benefits.js';
import { merchantOffersOf, merchantOfferStatus } from './personalOffers.js';
import { offerProgramFor, offerProgramInfo } from './offerPrograms.js';
import { cardGoals } from './goals.js';
import { vouchersOf, voucherState, voucherPeriod } from './vouchers.js';
import { writeRecord } from './store.js';
import { isObj } from './util.js';

export const ENTITLEMENT_CATEGORIES = Object.freeze(['offers', 'vouchers', 'travel', 'rewards', 'protection', 'service']);
export const ENTITLEMENT_MODES = Object.freeze(['available', 'progress', 'all']);
/** @param {unknown} mode */
export const entitlementMode = mode => mode === 'left' ? 'available' : ENTITLEMENT_MODES.includes(/** @type {any} */ (mode)) ? mode : 'available';

/** 旧版未分类的自定义／测试资料仍可读；正式目录已逐条标注。 @param {any} p */
export const entitlementKind = perkKind;
/** @param {any} prod @param {'earning'|'redemption'} route */
export const routedPerks = (prod, route) => (prod?.perks || []).map((p, i) => ({ p, i })).filter(x => entitlementKind(x.p) === route);

/** 这几项自己的待确认（benefit:<key>、goal:<key>、perk:<序号>） @param {any} prod @param {string[]} refs */
const pendingFor = (prod, refs) => (prod?.pending || []).filter(p => refs.includes(p.on)).map(p => p.text);
/**
 * 整节的待确认（on: 'perks'，多半是保险条款没读全）：卡片页的完整目录里写一次。不挂到每一项上——会籍、DashPass 这些和它无关，
 * 挂上去还会把要登记的项目挡在进度、可用以外
 * @param {any} prod
 */
export const cardPending = prod => (prod?.pending || []).filter(p => p.on === 'perks').map(p => p.text);
/** @param {any} c @param {string} key */
const mergePending = (a, b) => [...new Map([...a, ...b].map(x => [JSON.stringify(x), x])).values()];
const setupOf = (c, key) => !!key && isObj(c?.benefitSetup) && typeof c.benefitSetup[key] === 'boolean' ? c.benefitSetup[key] : null;
/** 资格还没定、不适用、已结束的不问登记（先确认资格，再登记） */
const NO_SETUP = ['optIn', 'optOut', 'ended'];

/**
 * 每行代表一个权益而不是一个页面分区。goal 与其说明通过 sameAs 合并；券在同一项内列实际收到的张数。
 * @param {any} state @param {any} card @param {string} day @returns {any[]}
 */
export function cardEntitlements(state, card, day) {
  if (!card || card.deleted) return [];
  // 关掉的卡：只列还能用的券（券有自己的到期日，能不能用看发卡行）；额度、进度、说明不再列，以前的记录在卡片页
  const closed = card.status === 'closed';
  const prod = product(card.product), rows = [], goals = closed ? [] : cardGoals(card, day);
  const hidden = new Set(Array.isArray(card.hidden) ? card.hidden : []);
  const defs = [...benefitDefs(card), ...benefitDefs(card, { hidden: true })];
  for (const def of defs) {
    const st = benefitStatus(state, card, def, day), v = st.version || def.versions.at(-1) || {};
    const key = 'benefit:' + def.key;
    const receipt = !!v.receipt;
    if (receipt) continue;
    const primaryOnly = !!card.au && v.holder === 'primary';
    const isHidden = hidden.has(def.key);
    // 隐藏了（不追踪）的也不问登记：完整目录里写「已隐藏」
    const setup = setupOf(card, key), setupNeeded = !closed && !isHidden && !!v.enroll && setup !== true && !NO_SETUP.includes(st.state);
    const isV = isVoucherDef(def);
    const availableVouchers = isV ? vouchersOf(state, card.id, def.key, day).filter(x => voucherState(x, day) === 'open') : [];
    const allVouchers = isV ? vouchersOf(state, card.id, def.key, day) : [];
    if ((st.state === 'ended' || closed) && !availableVouchers.length) continue;
    let available = !receipt && !isHidden && !primaryOnly && !setupNeeded &&
      (isV ? availableVouchers.length > 0 : st.state === 'perUse' || leftTotal([{ card: { ...card, au: false }, status: st }]).items > 0);
    // 一张实际收到的券可跨发放周期继续使用；资格不明、AU 主卡专属与隐藏仍不得算成可用。
    if (['optIn', 'optOut', 'notYet'].includes(st.state) && !closed) available = false;
    // 券：这一期预计会发、还没记收到的才等着到账（收到并用掉了的、AU 的不等：AU 的券记在主卡上）；以前一期的券还能用也照样提醒这一期的
    const missing = isV && !card.au && !closed && st.state === 'ok' ? voucherPeriod(state, card, def, day).missing : 0;
    // 用过、在等 4 年的不是待办（完整目录里照样有，写哪天起又能用）
    const progress = !closed && !isHidden && !primaryOnly && st.state !== 'optOut' && !(isV && card.au) &&
      (['optIn', 'needAnchor', 'firstYear', 'notYet'].includes(st.state) || setupNeeded || missing > 0);
    rows.push({ key, card, category: receipt ? 'rewards' : isV ? 'vouchers' : 'offers', type: 'benefit', name: v.name,
      note: v.note, refs: [key], pending: pendingFor(prod, [key]), status: st, def, available, progress, closed,
      setupNeeded, setup, setupKey: key, hidden: isHidden, primaryOnly, vouchers: availableVouchers, pastVouchers: allVouchers, missing,
      rank: availableVouchers[0]?.expires || st.resets || st.ends || '9999-12-31' });
  }
  for (const st of goals) {
    const g = st.goal, key = g.receiptKey ? 'benefit:' + g.receiptKey : 'goal:' + g.key;
    const linked = rows.find(r => r.def?.source === 'extra' && (card.extra || []).some(x => x.key === r.def.key && x.goalRule === g.key));
    if (linked) { linked.relatedGoal = st; linked.refs.push(key); linked.pending = mergePending(linked.pending, pendingFor(prod, [key])); linked.progress ||= st.state === 'ok' && (!st.done || st.pending > 0); continue; }
    rows.push({ key, card, category: g.kind === 'freeNight' ? 'vouchers' : g.kind === 'credit' ? 'offers' : g.kind === 'status' ? 'travel' : 'rewards',
      type: 'goal', hidden: !!g.receiptKey && hidden.has(g.receiptKey), name: g.name, note: g.note, refs: [key], pending: pendingFor(prod, [key]), goal: st, available: false,
      // 自动赠送一直可在完整目录找到，只有记过（哪一期都算）以后才进入待办，不给所有人挂提醒；记过的到了下一期照样提醒这一期
      progress: !(g.receiptKey && hidden.has(g.receiptKey)) && (st.state === 'ok' && (g.deposit ? tracked(card, g.key) && st.got < 1 : !st.done || st.pending > 0) || st.state === 'needAnchor'),
      rank: st.win?.end || '9999-12-31' });
  }
  for (const [i, p] of (closed ? [] : prod?.perks || []).entries()) {
    const kind = entitlementKind(p);
    // 账户领取的临时优惠只由私人 merchantOffers 展示；原目录位置保留给旧 key 和核对引用。
    if (p.manualOffer || kind === 'earning' || kind === 'redemption') continue;
    const key = 'perk:' + i;
    if (p.sameAs?.startsWith('perk:')) continue;
    const alias = p.sameAs && rows.find(r => r.key === p.sameAs);
    if (alias) { alias.refs.push(key); alias.pending = mergePending(alias.pending, pendingFor(prod, [key])); alias.explanation = perkText(p); continue; }
    for (const part of p.parts?.length ? p.parts : [{ key: '', kind, name: p.name || perkText(p), text: perkText(p) }]) {
      const id = key + (part.key ? ':' + part.key : '');
      // 登记状态是同步的个人记录：按资料库写的稳定 key 记（perk:<key>[:<部分>]），不按序号——说明挪动、删掉一条以后序号会变。
      // 没有 key 的说明不问登记
      const setupKey = typeof p.key === 'string' && p.key ? 'perk:' + p.key + (part.key ? ':' + part.key : '') : null;
      const setup = setupOf(card, setupKey);
      const note = part.text || perkText(p), en = text(note, 'en');
      const needsSetup = !p.offerProgram && !!setupKey && (typeof part.enroll === 'boolean' ? part.enroll : /enroll|activat|complimentary.*months|months.*complimentary/i.test(en) && !/no (?:pre-)?enrollment|no .*enrollment required|without enrollment/i.test(en));
      const pending = pendingFor(prod, [key]);
      rows.push({ key: id, card, category: ENTITLEMENT_CATEGORIES.includes(part.kind) ? part.kind : kind, type: 'info', name: part.name,
        note, infoKey: p.key || '', offerProgram: p.offerProgram || '', legacyProgramSetup: !!p.offerProgram && setup === true, label: part.key ? null : perkLabel(en), refs: [key], pending, setupNeeded: needsSetup && setup !== true, setup: p.offerProgram ? null : setup, setupKey: p.offerProgram ? null : setupKey,
        // 说明中的金额／次数不能凭文字解析成一份已可用额度；人工激活只表示已登记，不验证未知条款。
        available: part.kind === 'travel' && !pending.length && needsSetup && setup === true,
        progress: needsSetup && setup !== true && !pending.length, rank: '9999-12-31' });
    }
  }
  // 说明可以引用排在后面的另一条；第二遍合并，保留双方原始核对引用。
  for (const [i, p] of (prod?.perks || []).entries()) {
    if (p.manualOffer || !p.sameAs?.startsWith('perk:')) continue;
    const target = rows.find(r => r.key === p.sameAs);
    if (target) { target.refs.push('perk:' + i); target.pending = mergePending(target.pending, pendingFor(prod, ['perk:' + i])); target.explanation = perkText(p); }
  }
  // 公开优惠计划集中补齐，已有说明按计划去重；不是一笔已领取的额度，不挂待办或登记。
  const program = offerProgramFor(prod), programInfo = offerProgramInfo(program);
  if (!closed && programInfo && !rows.some(r=>r.offerProgram===program)) rows.push({
    key:'offerProgram:'+program,card,category:'offers',type:'info',name:null,note:programInfo.note,label:'merchantOffers',
    infoKey:'',offerProgram:program,legacyProgramSetup:false,refs:[],pending:[],setupNeeded:false,setup:null,setupKey:null,
    available:false,progress:false,rank:'9999-12-31',
  });
  for (const offer of merchantOffersOf(card)) {
    const status = merchantOfferStatus(card, offer, day);
    rows.push({key:'offer:'+offer.key,card,type:'merchantOffer',category:'offers',name:offer.merchant,note:[offer.requirement,offer.reward,offer.note].join(' '),offer,offerStatus:status,
      refs:[],pending:[],available:status.available,progress:status.progress,rank:status.rank,closed});
  }
  // 同一活动的互斥档位显示已选版本，而不是让“其实有”看起来能再领一份。
  for (const row of rows.filter(r=>r.type==='benefit'&&r.status.version?.optGroup)) {
    row.otherVersion = rows.find(r=>r.type==='benefit'&&r.key!==row.key&&r.status.version?.optGroup===row.status.version.optGroup&&card.opt?.[r.status.optKey||r.def.key]===true)?.name || null;
    row.versionChosen = card.opt?.[row.status.optKey||row.def.key]===true;
  }
  return rows;
}

/** 这条规则记过没有（哪一期都算） @param {any} card @param {string} rule */
const tracked = (card, rule) => (Array.isArray(card.goals) ? card.goals : []).some(x => isObj(x) && x.rule === rule);

/** 同一目录按任务视图筛选，始终保留 AU 的说明；不把它再计入账户合计。 @param {any[]} rows @param {string} mode */
export const visibleEntitlements = (rows, mode) => rows.filter(r => mode === 'all' ? true : mode === 'available' ? r.available : r.progress)
  .sort((a, b) => a.rank.localeCompare(b.rank));

/** 登记状态只由用户确认，整条卡记录合并；不登录银行、不根据消费推断已登记。 @param {any} state @param {string} id @param {string} key @param {boolean} active @param {string} day @param {number} [now] */
export function setEntitlementSetup(state, id, key, active, day, now = Date.now()) {
  const c = state.data.cards[id];
  if (!c || c.deleted || c.status === 'closed' || typeof active !== 'boolean') return null;
  const r = cardEntitlements(state, c, day).find(x => x.key === key);
  if (!r || r.primaryOnly || r.type === 'goal' || !r.setupKey) return null;
  return writeRecord(state, 'cards', { ...c, benefitSetup: { ...(isObj(c.benefitSetup) ? c.benefitSetup : {}), [r.setupKey]: active } }, now);
}

/** 达标、到账和使用独立；只在用户确认“收到的是券”后建立确定来源的券入口，不生成实际券、不改 got。
 * @param {any} state @param {string} id @param {string} rule @param {{name: string, count: number, linkKey?: string}} input @param {string} day @param {number} [now]
 */
export function ensureGoalVouchers(state, id, rule, input, day, now = Date.now()) {
  const c = state.data.cards[id], g = c && cardGoals(c, day).find(x => x.goal.key === rule);
  if (!c || c.deleted || c.au || c.status === 'closed' || !g || !['freeNight', 'credit', 'choice'].includes(g.goal.kind)) return null;
  const list = (c.extra || []).slice();
  const existing = list.find(x => x.goalRule === rule && x.voucher);
  if (existing) return existing.key;
  if (input.linkKey) {
    const n = list.findIndex(x => x.key === input.linkKey && x.voucher && !x.goalRule && x.source !== 'sub');
    if (n < 0) return null;
    list[n] = { ...list[n], goalRule: rule };
    writeRecord(state, 'cards', { ...c, extra: list }, now);
    return list[n].key;
  }
  if (validateExtra({ ...input, value: null, period: 'once', voucher: true })) return null;
  const key = 'x_goal_' + rule;
  if (list.some(x => x.key === key)) return null;
  list.push({ key, name: input.name.trim(), value: null, count: input.count, period: 'once', note: '', voucher: true, goalRule: rule });
  writeRecord(state, 'cards', { ...c, extra: list }, now);
  return key;
}

/** 短标题只概括条款主题；金额、期限和限制仍读完整原文。 @param {string} s */
export function perkLabel(s) {
  const rules = [
    // 一句里几种保障、援助服务里顺带提到行李、消费达标送的积分、买积分的折扣：先认整句的意思，不被后面的单项规则带偏
    [/baggage.*car rental|cell phone.*trip delay|trip cancellation.*rental/i, 'travelProtection'],
    [/travel accident.*lost luggage|lost luggage.*travel accident/i, 'accidentBaggage'],
    [/car rental.*purchase protection|purchase protection.*car rental/i, 'rentalPurchase'],
    [/^travel (?:and|&) emergency assistance/i, 'travelAssistance'],
    [/bonus points after you spend|after you spend .*bonus points/i, 'spendPoints'],
    [/purchased (?:\w+ )?points|point-purchase/i, 'pointPurchase'],
    [/ACMI/i, 'installments'], [/Priceless/i, 'experiences'], [/rental theft.collisi/i, 'rental'],
    [/anniversary bonus/i, 'annualPoints'], [/standard shipping/i, 'shipping'], [/birthday surprise/i, 'birthday'],
    [/event tickets/i, 'events'], [/in.store purchases at Micro Center/i, 'storeUse'],
    [/purchase.*extended|extended.*purchase/i, 'purchaseWarranty'],
    [/trip delay.*cancellation|cancellation.*trip delay/i, 'travelProtection'],
    [/trip.*cancellation.*interruption/i, 'cancel'],
    [/trip delay/i, 'delay'], [/baggage delay/i, 'bagDelay'], [/lost.*(?:luggage|baggage)|baggage insurance/i, 'baggage'],
    [/cell phone|phone coverage/i, 'phone'], [/extended warranty/i, 'warranty'], [/purchase protection|purchase security|damage.theft purchase/i, 'purchase'],
    [/car rental loss|rental.*(?:damage|coverage|insurance)|auto rental/i, 'rental'],
    [/return protection/i, 'returns'], [/evacuation/i, 'evacuation'], [/travel accident/i, 'accident'],
    [/zero liability|liability guarantee/i, 'liability'],
    [/no .*fees|no fees/i, 'fees'],
    [/headstart/i, 'mqd'], [/elite night|qualifying nights/i, 'nights'], [/bonus points.*anniversary/i, 'annualPoints'],
    [/companion pass qualifying/i, 'companionPoints'], [/tier qualifying points|loyalty points|qualifying credits/i, 'statusPoints'],
    [/priority pass|airport lounge|lounge access|sky club/i, 'lounges'],
    [/second checked bag/i, 'secondBag'], [/first.*checked bag/i, 'bags'], [/boarding|preferred seats|extra legroom/i, 'seats'],
    [/hilton honors.*(?:gold|silver|diamond)/i, 'hiltonStatus'], [/marriott bonvoy.*(?:gold|silver|platinum)/i, 'marriottStatus'],
    [/ihg.*(?:gold|silver|platinum)|automatic gold/i, 'ihgStatus'], [/discoverist/i, 'hyattStatus'], [/aeroplan 25k/i, 'aeroplanStatus'],
    [/hertz|national.*(?:status|emerald)|avis/i, 'rentalStatus'],
    [/dashpass/i, 'dashpass'], [/instacart/i, 'instacart'], [/apple tv|apple music/i, 'appleSubscriptions'], [/uber one/i, 'uberOne'],
    [/squarespace/i, 'squarespace'], [/chatgpt/i, 'chatgpt'], [/free night reward.*spend|free night reward.*purchases/i, 'spendNight'],
    [/fourth night|fourth reward night/i, 'fourthNight'],
    [/experience credit|property credit|hotel collection|fine hotels|visa hotel/i, 'hotelBenefits'],
    // 同一张卡上常有好几条航班优惠：机上消费返还、积分机票折扣分开叫，不叫成同一个名字
    [/in-?flight/i, 'inflight'], [/award flights|takeoff/i, 'awardDiscount'], [/20% back|25% back/i, 'flightSavings'],
    [/offers vary|\bamex offers\b|\bchase offers\b|wells fargo deals/i, 'merchantOffers'],
    [/global assist/i, 'globalAssist'], [/roadside/i, 'roadside'], [/travel.*emergency|travel\/emergency/i, 'travelAssistance'],
    [/concierge/i, 'concierge'], [/hotel.*wi.fi/i, 'wifi'], [/employee cards|authorized users at no extra/i, 'extraCards'],
    [/presale|reserved tickets|entertainment|ticket sales/i, 'events'], [/resy/i, 'resy'], [/lowest hotel rate/i, 'rateGuarantee'],
    [/venue concessions offer|venue collection food/i, 'venueOffer'], [/venue/i, 'venueAccess'],
  ];
  return rules.find(([re]) => /** @type {RegExp} */ (re).test(s))?.[1] || null;
}
