// 一张卡（#/c/<id>）：最上面是卡面（近似那张卡的颜色）、卡名（全名：自己起的 → 资料库的）、发卡行 · 尾号、状态；下面一节一节：
//   资料：开卡（持卡多久）、关卡、年费（下次大概哪天扣；算不出写缺什么）、Chase 5/24（和 Notion 的公式一样）、卡种、加成；发卡行、尾号、状态在最上面已经写了，
//     这里不重复（只有宣布了 / 生效了的换发卡行另写一行，影响怎么用）
//   要复核的（core/review.js，写在资料上面）：年费是导入时自动改成跟着资料库的、连着的资料库的卡和名字对不上、笔记里提到以前换过卡
//   产品变更（升级 / 降级过的才有）：哪天、从哪张换过来的；开卡日期不变
//   开卡奖励（写了奖励或要花多少才有；申请时那一份 offer，资料核对不改它）：奖励、要求（自己写的；没写就按几个月 / 几天内消费多少拼一句，照条款写的单位）、
//     截止（写明的 / 按开卡日期估的 / 起算日不清楚要自己填）、依据、条款的持有要求、附带的权益（ui/offer.js）、进度条和「已花 $x / $y」、状态一句；
//     进行中「更新已花」「标记为已到账」（今天）；到账没有不知道、旧版推断的、过了截止的给三种选择；以前的条件原文里还有、「要求」里没有的；
//     笔记里写着的已到账、已花、截止日（建议：采用 / 编辑笔记 / 忽略）
//   福利：这一期用了多少、还剩多少、哪天重置，点一行打开记一笔的面板（ui/usageSheet.js）；「管理」里隐藏资料库的、改 / 删自己加的；
//         「已隐藏（N）」能重新追踪；「添加自定义福利」。关掉的卡不再追踪，只淡淡地列出以前用过的
//   其他权益、怎么攒点（每类几倍、每美元大概值几美分，按设置里的积分估值）、限时活动（有起止的，不收起来）；
//   参考资料默认收起（ui/parts.js 的 fold，点组名展开）：怎么花点（怎么用最划算、转点伙伴、过期规则）、提示、发卡行的申卡规则、资料变动；笔记、提醒；
//   最下面「资料来源与核对详情」（收起来的，标题旁一句这张卡的核对状态）：这张卡、积分计划、发卡行各自核对过没有、待确认哪几项、发卡银行的全名、出处（新标签页打开）。
//   每一节下面不再写来源（三处都是同一句，读起来是噪音）；会影响怎么用的缺口写在那一项旁边（「待确认：…」）。
//   资料库里没有的卡：攒点、花点换成一句「在编辑里选一张」。关掉的卡：权益、攒点、花点上面说一句那是资料库现在的样子（持卡时可能不一样）。
// 顶栏：返回（双栏右栏里 CSS 藏起来：左栏「信用卡」就是上一页）、「编辑」（#/c/<id>/edit）。卡不在了（地址错了、别的设备删掉了）→ 回「信用卡」并提示。
// 自己管更新（返回 onChange）：数据变了（记了一笔、同步来的、撤销）就地重画，焦点按 data-fid 放回；「管理」开着没有、「已隐藏」展开没有留在这一页里。
// 改数据一律经过 core（cards.js 的 setSpent / setSubPaid，benefits.js 的 setHidden / addExtra / updateExtra / removeExtra，
// review.js 的复核：年费、连着的资料库的卡、到账、笔记里的建议），页面不自己算。
// 福利一行的写法（福利名、还剩多少、进度条、今年的日子不写年）和记一笔的面板用同一套（ui/usageSheet.js 导出的）：福利页、卡片页、概览写得一样；
// 隐藏、重新追踪、删掉自己加的福利，提示条和确认框的话也和面板里的一样（ben.*）。
import { h, icon, backText, linkTo } from '../ui/dom.js';
import { t, listJoin } from '../i18n.js';
import { pill, meter, facts, sec, fold } from '../ui/parts.js';
import { field, showErr, onEnter, discardGuard } from '../ui/form.js';
import { cardFaceEl } from '../ui/cardTile.js';
import { openUsage, benefitName, leftText, hasLeft, usageMeter, dayText, amountText, rangeText } from '../ui/usageSheet.js';
import { liveCard, cardName, officialName, showsOfficial, bankInfo, cardIssuer, cardFee, feeSource, isBusiness, issuerKeyOf, endingText, status524, nextFee, feeDateGap, subInfo, setSpent, setSubPaid } from '../core/cards.js';
import { reviewFor, resolveFee, resolveLink, acceptHint, dismissHint } from '../core/review.js';
import { hintRow, paidActs, legacyReqRow } from '../ui/review.js';
import { offerView } from '../ui/offer.js';
import { reqBody } from '../core/util.js';
import { vouchersOf, voucherState, voucherPeriod } from '../core/vouchers.js';
import { cardStatuses, endedStatuses, optStatuses, setOpt, isVoucherDef, benefitDefs, usesOf, setHidden, validateExtra, addExtra, updateExtra, removeExtra } from '../core/benefits.js';
import { earnRows, cppOf, programOf, setProgram } from '../core/earn.js';
import { openPickSheet, openCapSheet, openRuleSheet } from '../ui/earnEdit.js';
import { product, program, issuer, text, productChanges, sharedCheck, checkKind, sharedKind } from '../core/catalog.js';
import { PROGRAMS } from '../data/catalog.js';
import { PERIODS, CATALOG_PERIODS } from '../core/periods.js';
import { fmtDate, fmtMonth, heldFor, isDay, cmpDay } from '../core/days.js';
import { fmtUsd, fmtNum, fmtTimes, fmtCents, readMoney } from '../core/money.js';

const STATUS_TONE = { active: 'ok', spending: 'warn', closed: 'muted' };

/** 出处的链接：只认 http / https，显示域名（去掉 www.）；认不出的不画 @param {unknown} s */
function sourceOf(s) {
  try {
    const u = new URL(String(s));
    return /^https?:$/.test(u.protocol) ? { href: u.href, host: u.hostname.replace(/^www\./, '') } : null;
  } catch (e) { return null; }
}

/** 共用实体待确认的一项：「过期规则（打不开）」「第 2 条规则（条款不明确）」 @param {{ what: string, why: string }} o */
const sharedOpenText = o => {
  const [kind, n] = String(o.what).split(':');
  return (kind === 'rule' ? t('card.chk.rule', { n: Number(n) + 1 }) : t('card.chk.' + kind)) + t('card.chk.why', { why: t('card.chk.why.' + o.why) });
};

/** 待确认的一项：「福利「机票额度」（条款不明确）」 @param {any} prod @param {{ what: string, why: string }} o @param {string} lang */
function openText(prod, o, lang) {
  const [kind, key] = String(o.what).split(':');
  const b = key && prod ? (prod.benefits || []).find((/** @type {any} */ x) => x.key === key) : null;
  const what = kind === 'benefit' || kind === 'who' ? t('card.chk.' + kind, { name: b ? text(b.name, lang) : key }) : t('card.chk.' + kind);
  return what + t('card.chk.why', { why: t('card.chk.why.' + o.why) });
}
/**
 * 「资料来源与核对详情」标题旁那一句：这张卡自己的核对记录是哪一种（core/catalog.js 的 checkKind：已核对 / 部分核对 / 没成功 / 没核对过）；
 * 资料库里没有的卡写发卡行规则的。标题管的是展开以后的几部分：这张卡完整核对过、可是页面上用到的积分计划或发卡行规则没核对完整的，
 * 写「部分已联网核对」，不让人以为全都核对过。各自的日子在展开以后分开写，不混
 * @param {any} prod @param {string} issuerKey
 */
export function srcStatus(prod, issuerKey) {
  if (!prod) return t('card.src.s.' + sharedKind('issuer:' + issuerKey));
  const kind = checkKind(prod.verified, prod.check);
  const parts = [program(prod.program) ? 'program:' + prod.program : '', issuer(issuerKey) ? 'issuer:' + issuerKey : ''].filter(Boolean);
  return t('card.src.s.' + (kind === 'ok' && parts.some(e => sharedKind(e) !== 'ok') ? 'partial' : kind));
}
/**
 * 资料库写的「待确认」（会影响现在怎么用的缺口，data 的 pending：{ on: 'benefit:<key>' | 'earn:<key 或序号>' | 'perk:<序号>' | 'perks' |
 * 'redeem:<序号>' | 'partners' | 'expiry', text }）：放在对应项目旁边，一句话说缺什么
 * @param {any} ent 卡或积分计划 @param {string} on @param {string} lang @returns {string[]}
 */
const pendingOf = (ent, on, lang) => (ent && Array.isArray(ent.pending) ? ent.pending.filter((/** @type {any} */ p) => p && p.on === on).map((/** @type {any} */ p) => text(p.text, lang)).filter(Boolean) : []);
/** 一个项目旁边的「待确认：…」（没有 → null） @param {string[]} list */
const pendingEl = list => (list.length ? h('span.cd-pending', null, list.map(why => t('card.pending', { why })).join(' ')) : null);

/** 申卡规则每条是哪一种（data/issuers.js 的 kind）→ 标签的颜色：条款绿、公告紫、经验琥珀、估算灰 */
const RULE_TONE = { terms: 'ok', notice: 'done', exp: 'warn', est: 'muted' };

/** @param {{ openUsage?: typeof openUsage }} [deps] 测试用：假的「记一笔」面板 */
export function render(main, params, ctx, deps = {}) {
  const id = params.id;
  const lang = ctx.lang();
  const card = () => liveCard(ctx.state, id);
  const path = '/c/' + encodeURIComponent(id);
  let leaving = false;
  /** 开着的面板（更新已花、自己加的福利）：卡不在了、离开这一页时一起关掉，不留一个改不了东西的面板盖在别的页面上 */
  let openSheet = null;
  const closeSheet = () => { const s = openSheet; openSheet = null; if (s) s.close(); };
  function gone() {
    if (leaving) return;
    leaving = true;
    closeSheet();
    queueMicrotask(() => { ctx.navigate('/cards', { replace: true }); ctx.toast(t('card.gone')); });
  }
  if (!card()) { gone(); return undefined; }

  // 这一页自己的开关：「管理」（隐藏 / 改 / 删福利）开着没有、「已隐藏」展开没有。重画时留着，换一张卡就是新的
  const ui = { manage: false, hiddenOpen: false, endedOpen: false, noOpen: false, srcOpen: false, fold: /** @type {Record<string, boolean>} */ ({}) };
  // 改完数据以后焦点要去的地方（刚点的按钮会跟着那一行一起没了）：下一次重画时用
  let pendingFocus = null;

  const navbar = h('header.navbar.lp-nav.cd-nav', null,
    h('button.back', { type: 'button', onclick: () => ctx.back('/cards') }, icon('back'), backText(ctx, t('nav.cards'))),
    h('div.nav-acts', null, h('a.tb-btn.cd-edit', { href: '#' + path + '/edit', onclick: linkTo(ctx, path + '/edit'), dataset: { fid: 'cd-edit' } }, icon('pencil'), t('common.edit'))));
  const content = h('div.page.cd-page');

  // ---------- 日子、钱的写法 ----------
  const today = () => ctx.today();
  /** 以后的日子（重置、扣年费、提醒）：今年的不写年份 @param {string} d */
  const soon = (d) => dayText(d, lang, today());
  /** 已经过去的日子（开卡、关卡、到账）一律写年份 @param {string} d */
  const day = (d) => fmtDate(d, lang);

  // ---------- 最上面：卡面、名字、发卡行 · 尾号、状态 ----------
  function head(c) {
    const sub = [cardIssuer(c), endingText(c.ending)].filter(Boolean).join(' · ');
    // 自己起的名字和官方名称不一样：大字写设置里选的那一种，另一种小字写在下面（两种都留着）
    const mine = String(c.name || '').trim(), official = officialName(c);
    const shown = cardName(c);
    const alt = mine && official && mine !== official ? (shown === official ? t('card.altMine', { name: mine }) : t('card.altOfficial', { name: official })) : '';
    return h('div.cd-head', null,
      h('div.cd-hero', null, cardFaceEl(c, { size: 'hero' })),
      h('h1.cd-name', { tabindex: -1, dataset: { fid: 'lp-title' } }, shown || t('card.untitled')),
      alt ? h('p.cd-alt', null, alt) : null,
      sub ? h('p.cd-meta', null, sub) : null,
      h('p.cd-pills', null, pill(t('card.status.' + c.status), STATUS_TONE[c.status] || 'muted'), c.au ? pill(t('card.auTag'), 'muted') : null));
  }

  // ---------- 资料 ----------
  function factsSec(c) {
    const closed = c.status === 'closed';
    const held = isDay(c.openDate) ? heldFor(c.openDate, closed && isDay(c.closeDate) ? c.closeDate : today()) : null;
    const kind = c.au ? 'au' : isBusiness(c) ? 'business' : 'personal';
    const kindText = t('card.kind.' + kind) + (c.au && String(c.auNote || '').trim() ? ' · ' + String(c.auNote).trim() : '');
    // 发卡行、尾号、状态最上面写着，这里不重复；宣布了 / 生效了的换发卡行影响怎么用，另写一行
    return sec(t('card.h.facts'), h('div.cd-facts', null, facts([
      [t('card.f.issuer'), issuerEl(c)],
      // 导入的旧写法（不是 YYYY-MM-DD）原样写出来，不吞掉
      [t('card.f.opened'), isDay(c.openDate) ? [day(c.openDate), held ? h('small', null, t('card.held', { y: held.years, m: held.months })) : null] : c.openDate],
      [t('card.f.closed'), isDay(c.closeDate) ? day(c.closeDate) : c.closeDate],
      [t('card.f.fee'), feeEl(c)],
      [t('card.f.s524'), s524El(c)],
      [t('card.f.kind'), kindText],
      [t('card.f.boost'), c.boost > 0 ? '+' + fmtNum(c.boost) + '%' : null],
    ])), { id: 'facts' });
  }
  /**
   * 发卡行那一格：只在宣布了还没生效的换发卡行（公告日期、预计；预计的时间到了也不当成换了）、生效了的（历史）时才有——品牌最上面写着；
   * 发卡银行的全名、申请时自己记的放在最下面的详情里（bankLines）
   */
  function issuerEl(c) {
    const b = bankInfo(c, today());
    if (!b.pending.length && !b.done.length) return '';
    const eta = (/** @type {any} */ x) => (x.expected ? text(x.expected, lang) : '');
    return [b.brand,
      ...b.pending.map(x => h('small.cd-bank-pending', null, eta(x) ? t('card.bankPending', { date: day(x.announced), to: x.to, eta: eta(x) }) : t('card.bankPendingNoEta', { date: day(x.announced), to: x.to }))),
      ...b.done.map(x => h('small', null, t('card.bankDone', { date: day(x.effective), to: x.to, announced: day(x.announced) })))];
  }
  /** 详情里的发卡银行全名（关掉的卡写关卡时的）、申请时自己记的 @param {any} c */
  function bankLines(c) {
    const b = bankInfo(c, today());
    return [b.bank ? h('p', null, t(c.status === 'closed' ? 'card.bankAtClose' : 'card.bankNow', { bank: b.bank })) : null,
      b.recorded ? h('p', null, t('card.bankRecorded', { name: b.recorded })) : null];
  }
  /**
   * 年费：$550（下面一小行：下次大概哪天扣）；0 写免年费；不知道写不知道。跟着资料库的写一句（资料库改了会跟着变）：
   * 关掉的卡跟着资料库时说清楚那是资料库现在的年费，不一定是当时付的
   */
  function feeEl(c) {
    const fee = cardFee(c);
    // 资料库没确认现行年费（自己也没写）：写「待确认」和缺什么，不当成免年费
    const prod0 = product(c.product);
    if (fee == null && prod0 && prod0.fee == null) return [h('span.muted', null, t('card.feePending')), pendingEl(pendingOf(prod0, 'fee', lang))];
    if (fee == null) return h('span.muted', null, t('card.feeUnknownShort'));
    const from = feeSource(c);
    // 跟着资料库的年费：关掉的卡说一句那是资料库现在的、不一定是当时付的；在用的卡不解释（编辑页的年费框旁边说了）
    const srcNote = from === 'catalog' && c.status === 'closed' ? h('small', null, t('card.feeCatalogClosed')) : null;
    if (!(fee > 0)) return [t('card.feeNone'), srcNote];
    const next = nextFee(c, today());
    // 算不出扣费日：说缺什么（开卡日期或卡年从哪天开始），不空着
    const gap = !next && feeDateGap(c) ? h('small.cd-fee-gap', null, t('card.feeDateGap')) : null;
    return [h('span.num', null, fmtUsd(fee)), next ? h('small', null, t('card.feeNext', { date: soon(next) })) : gap, srcNote];
  }
  /** Chase 5/24：和 Notion 的公式一样的一句（pill 能折行：长的那几句在窄屏上不省略） */
  function s524El(c) {
    const s = status524(c, today());
    const p = (key, tone, vars) => pill(t(key, vars), tone, { cls: 'wrap' });
    // 自己定了计不计入（count524）：照它，另外说一句是自己设的
    if (c.count524 === false) return [p('s524.excluded', 'ok'), h('small', null, t('s524.mine'))];
    if (c.count524 === true && s.kind === 'in') return [p('s524.in', 'hot', { date: day(s.drop), n: s.months }), h('small', null, t('s524.mine'))];
    if (s.kind === 'business') return p('s524.business', 'ok');
    if (s.kind === 'out') return s.drop ? p('s524.out', 'ok', { month: fmtMonth(s.drop, lang) }) : p('s524.outNoDate', 'ok');
    if (s.kind === 'au') return [p('s524.au', 'warn'), h('small', null, t('s524.auDrop', { date: day(s.drop) }))];
    if (s.kind === 'in') return p('s524.in', 'hot', { date: day(s.drop), n: s.months });
    return p('s524.unknown', 'muted');
  }

  // ---------- 开卡奖励 ----------
  /** 要求：开卡几个月 / 几天内消费多少（只写了一样就写那一样）。天数照写天数，不换成几个月 @param {ReturnType<typeof subInfo>} s */
  function reqText(s) {
    const spend = s.spend != null ? fmtUsd(s.spend) : '';
    if (s.days != null) return spend ? t('card.subReqDays', { n: s.days, spend }) : t('card.subReqDaysOnly', { n: s.days });
    if (s.months) return spend ? t('card.subReq', { months: s.months, spend }) : t('card.subReqMonths', { months: s.months });
    return spend ? t('card.subReqSpend', { spend }) : '';
  }
  /** 截止是怎么来的：估的「截止日按开卡日期 + 3 个月估算，以发卡行为准」；起算日不清楚的要自己填；写明的不另说 @param {ReturnType<typeof subInfo>} s */
  function byText(s) {
    // 日子写在状态那一句里（「还差 $1,150，1月20日截止」）：这里只说截止是怎么来的
    if (s.byKind === 'est') return s.days != null ? t('card.byEstDays', { n: s.days }) : t('card.byEstMonths', { n: s.months });
    // 算不出：缺开卡日期（补上就能估）和起算日不是开卡日（要自己填截止日）分开说
    if (s.byKind === 'ask') return t(s.need === 'openDate' ? 'card.byNeedOpen' : 'card.byAsk');
    return '';
  }
  /** 状态一句：到账了哪天 / 到账没有不知道 / 过了截止还没到 / 进行中还差多少、哪天截止（今天截止的不写「还有 0 天」） @param {ReturnType<typeof subInfo>} s */
  function stateText(s) {
    if (s.state === 'done') return s.check ? t('sub.doneGuess') : s.got ? t('sub.done', { date: day(s.got) }) : t('sub.doneNoDate');
    if (s.state === 'unknown') return s.by ? t('sub.unknownBy', { date: day(s.by) }) : t('sub.unknown');
    if (s.state === 'missed') return t('sub.missed', { date: day(s.by) });
    // 明确记了已达标：只等到账（截止日不再催）
    if (s.qualified) return t('sub.qualified');
    const left = s.left != null && s.left > 0 ? fmtUsd(s.left) : '';
    // 花够了：以前的记录当成等到账；明确选了「未达标」的只说花够了（可能还有别的条件），照样写截止
    if (s.left === 0 && s.explicit) return s.by && s.daysLeft != null && s.daysLeft >= 0 ? t('card.subSpentMetBy', { date: soon(s.by), days: s.daysLeft }) : t('card.subSpentMet');
    if (s.left === 0) return t('card.subMet');
    if (s.byKind === 'ask') return left ? t('card.subLeftNoDate', { left }) : t('card.subOpen');
    if (s.by && s.daysLeft === 0) return left ? t('card.subTodayLeft', { left }) : t('card.subToday');
    if (s.by) return left ? t('sub.active', { left, date: soon(s.by), days: s.daysLeft }) : t('sub.activeNoSpend', { date: soon(s.by), days: s.daysLeft });
    return left ? t('card.subLeftNoDate', { left }) : t('card.subOpen');
  }
  function subSec(c) {
    const s = subInfo(c, today());
    const extra = offerView(c.sub, { openDate: String(c.openDate || ''), today: today(), lang });
    if (!s.offer.trim() && s.spend == null && !reqBody(s.req) && !extra.length) return null;
    const done = s.state === 'done';
    // 到账了：截止是怎么估的不用再说
    // 自己写了「要求」的照写（一句话里可能还有别的条件）；没写的按消费多少、几个月以内拼一句
    const own = reqBody(s.req), req = own ? '' : reqText(s), by = done || s.qualified ? '' : byText(s);
    const spent = s.spent || 0;
    const showSpend = !done && (s.spend != null || s.spent != null);
    const stateIc = done && !s.check ? 'check' : s.state === 'missed' || s.check || s.state === 'unknown' ? 'alert' : 'clock';
    // 笔记里写着、还没记的（已到账、已花、截止日）：放在这一节里，采用 / 忽略
    const items = reviewFor(ctx.state, today(), id);
    const hints = items.filter(r => r.kind === 'hint' && r.hint && r.hint.field !== 'change');
    // 以前的条件原文里还有、「要求」里没有的（拿不准的才问，一次）
    const legacy = items.filter(r => r.kind === 'req');
    // 到账的几个按钮：进行中、过了截止还没到的是「更新已花」「标记为已到账」；不知道到账没有、旧版推断的给三种选择（core/review.js 的 resolvePaid）
    const paidBtns = s.state === 'unknown' || s.check
      ? paidActs(ctx, { col: 'cards', id, current: s.paid, guess: s.check, today, onDone: () => act('cd-sub-state', () => {}), prefix: 'cd-paid' })
      : null;
    return sec(t('card.h.sub'), h('div.card.cd-bonus', null, [
      s.offer.trim() ? h('p.cd-offer', null, s.offer.trim()) : h('p.cd-offer.muted', null, t('card.subNoOffer')),
      // 自己写的要求：小标题「要求」单独一行，下面原样（保留换行）；拼出来的那句本身就是要求，不加标题
      own ? h('div.req-block', null, h('p.req-h', null, t('card.subReqH')), h('p.cd-req.req-text', null, own)) : req ? h('p.cd-req', null, req) : null,
      by ? h('p.cd-req.cd-by' + (s.byKind === 'ask' ? '.warn' : ''), null, by,
        s.byKind === 'ask' ? [' ', h('a.cd-fill-by', { href: '#' + path + '/edit', onclick: linkTo(ctx, path + '/edit'), dataset: { fid: 'cd-fill-by' } }, t(s.need === 'openDate' ? 'card.fillOpen' : 'card.fillBy'))] : null) : null,
      ...extra,
      showSpend && s.spend != null ? meter(spent, s.spend, { tone: s.left === 0 ? 'ok' : 'accent',
        label: t('card.subMeter', { spent: fmtUsd(spent), spend: fmtUsd(s.spend) }) }) : null,
      showSpend ? h('p.cd-spent.num', null, s.spend != null ? t('card.subSpent', { spent: fmtUsd(spent), spend: fmtUsd(s.spend) }) : t('card.subSpentOnly', { spent: fmtUsd(spent) })) : null,
      // 状态那一句带 tabindex：标记到账以后按钮没了，焦点放在这里，读屏接着念「哪天到账」
      h('p.cd-state.' + s.state + (s.check ? '.guess' : ''), { tabindex: -1, dataset: { fid: 'cd-sub-state' } }, icon(stateIc), h('span', null, stateText(s))),
      paidBtns,
      !paidBtns && !done ? h('div.cd-sub-acts', null,
        // 已达标的只剩「标记为已到账」
        s.qualified ? null : h('button.btn.small', { type: 'button', dataset: { fid: 'cd-spent' }, onclick: () => spentSheet() }, t('card.updateSpent')),
        h('button.btn.small.primary', { type: 'button', dataset: { fid: 'cd-got' }, onclick: () => markGot() }, t('card.markGot'))) : null,
      legacy.length ? h('ul.rv-hints', null, legacy.map(r => legacyReqRow(ctx, r, { current: s.req, onDone: () => act('cd-sub-state', () => {}) }))) : null,
      hints.length ? h('ul.rv-hints', { 'aria-label': t('rev.hintsH') }, hints.map(r => hintRow(ctx, r, { lang, today, onDone: () => act('cd-sub-state', () => {}) }))) : null,
    ].filter(Boolean)), { id: 'sub' });
  }
  /** 「更新已花」：一个金额框（$1,850.50、1850 都认；空的 = 没记），回车或「保存」存，10 秒内能撤销 */
  function spentSheet() {
    const c = card();
    if (!c) return;
    const s = subInfo(c, today());
    const start = s.spent != null ? String(s.spent) : '';
    const input = h('input.cd-spent-in', { type: 'text', inputmode: 'decimal', value: start, placeholder: '$0', autocomplete: 'off', enterkeyhint: 'done', dataset: { fid: 'cd-spent-in' } });
    const row = field(t('card.spentLabel'), input, { help: reqText(s) || null });
    /** @type {any} */
    let sh = null;
    function save() {
      const v = input.value.trim();
      const amount = v ? readMoney(v) : null;
      if (v && amount == null) { showErr(row, 'card.spentErr'); input.focus(); return; }
      sh.close();
      // 卡在面板开着的时候被删了：setSpent 什么也不改（页面自己会回「信用卡」）
      ctx.mutate(st => setSpent(st, id, v, Date.now()), { undoLabel: v ? t('card.spentSaved', { amount: fmtUsd(amount) }) : t('card.spentCleared') });
    }
    input.addEventListener('keydown', onEnter(save));
    input.addEventListener('input', () => showErr(row, null));
    sh = ctx.sheet(h('div.form.cd-form', null, row), {
      title: t('card.updateSpent'), cls: 'cd-sheet',
      foot: [h('button.btn', { type: 'button', onclick: () => sh.close() }, t('common.cancel')), h('button.btn.primary', { type: 'button', dataset: { fid: 'cd-spent-save' }, onclick: save }, t('common.save'))],
      beforeClose: discardGuard(ctx, () => input.value.trim() !== start, () => sh),
      onClose: () => { if (openSheet === sh) openSheet = null; },
    });
    openSheet = sh;
    input.focus();
    if (typeof input.select === 'function') input.select();
  }
  function markGot() {
    // 两个按钮马上就没了：焦点先挪到状态那一句（重画后放回同一句，读屏念「今天到账」）
    pendingFocus = 'cd-sub-state';
    ctx.mutate(st => setSubPaid(st, id, 'yes', today(), Date.now()), { undoLabel: t('card.subMarked') });
    queueMicrotask(() => { pendingFocus = null; });
  }

  // ---------- 要复核的：年费是导入时自动改成跟着资料库的、连着的资料库的卡和名字对不上、笔记里提到以前换过卡 ----------
  function checkSec(c) {
    const items = reviewFor(ctx.state, today(), id).filter(r => r.kind === 'fee' || r.kind === 'link' || (r.kind === 'hint' && r.hint && r.hint.field === 'change'));
    if (!items.length) return null;
    const prod = product(c.product);
    const row = (r) => {
      if (r.kind === 'fee') {
        const fee = r.fee;
        return h('li.rv-item', null, h('p', null, t('rev.feeQ', { fee: fee > 0 ? fmtUsd(fee) : t('card.feeNone') })),
          h('div.rv-acts', null,
            h('button.btn.small.primary', { type: 'button', dataset: { fid: 'cd-fee-fix' }, onclick: () => act('lp-title', () => ctx.mutate(st => resolveFee(st, id, fee, Date.now()), { undoLabel: t('rev.feeFixed', { fee: fmtUsd(fee) }) })) }, t('rev.feeFix', { fee: fmtUsd(fee) })),
            h('button.btn.small', { type: 'button', dataset: { fid: 'cd-fee-follow' }, onclick: () => act('lp-title', () => ctx.mutate(st => resolveFee(st, id, null, Date.now()), { undoLabel: t('rev.feeFollowed') })) }, t('rev.feeFollow'))));
      }
      if (r.kind === 'link') {
        return h('li.rv-item', null, h('p', null, t('rev.linkQ', { name: String(c.name || ''), product: prod ? prod.short || prod.name : '' })),
          h('div.rv-acts', null,
            h('button.btn.small', { type: 'button', dataset: { fid: 'cd-link-keep' }, onclick: () => act('lp-title', () => ctx.mutate(st => resolveLink(st, id, 'keep', Date.now()), { undoLabel: t('rev.linkKept') })) }, t('rev.linkKeep')),
            h('button.btn.small', { type: 'button', dataset: { fid: 'cd-link-drop' }, onclick: () => act('lp-title', () => ctx.mutate(st => resolveLink(st, id, '', Date.now()), { undoLabel: t('rev.linkDropped') })) }, t('rev.linkDrop')),
            h('a.btn.small', { href: '#' + path + '/edit', onclick: linkTo(ctx, path + '/edit') }, t('rev.linkOther'))));
      }
      return hintRow(ctx, r, { lang, today, onDone: () => act('lp-title', () => {}) });
    };
    return sec(t('rev.cardH'), h('ul.rv-list', { 'aria-label': t('rev.cardH') }, items.map(row)), { id: 'check' });
  }

  // ---------- 产品变更：同一个账户换过卡（升级 / 降级），开卡日期不变，以前的福利记录还算在原来那张卡下面 ----------
  function changesSec(c) {
    const list = (Array.isArray(c.changes) ? c.changes : []).slice().sort((a, b) => cmpDay(a.date, b.date));
    if (!list.length) return null;
    return sec(t('card.h.changes'), h('ul.group.cd-list.cd-changes', { 'aria-label': t('card.h.changes') }, list.map(x => {
      const from = product(x.from);
      const was = String(x.fromName || '').trim() || (from ? from.short || from.name : t('card.changeCustom'));
      return h('li', null, h('div.group-row.cd-change', null,
        h('span.cd-change-date.num', null, isDay(x.date) ? day(x.date) : String(x.date || '')),
        h('span.cd-change-main', null, t('card.changeFrom', { name: was }), x.note ? h('span.cd-change-note', null, String(x.note)) : null)));
    })), { foot: t('card.changesFoot'), id: 'changes' });
  }

  // ---------- 福利 ----------
  /** 一项的名字（资料库的按界面语言；自己加的是用户写的字，原样；都没有写「未命名福利」） */
  const benName = (st) => benefitName(st.version, lang);
  /** 点一行：打开记一笔的面板；关了以后焦点回到这一行（面板开着时这一页可能重画过，按 data-fid 找新的；在面板里隐藏了就给「已隐藏」） */
  function openBen(cardId, key, fid) {
    (deps.openUsage || openUsage)(ctx, cardId, key, { onClose: () => setTimeout(() => {
      const a = document.activeElement;
      if (a && a !== document.body && a.isConnected !== false && main.contains(a)) return;
      if (!focusFid(fid)) focusFid('cd-hidden') || focusFid('lp-title');
    }, 0) });
  }
  /** 多久重置 · 哪天重置（还有几天）/ 随时可用 / 哪天起又能用 / 要先填开卡日期 */
  function benWhen(st) {
    const per = st.version && CATALOG_PERIODS.includes(st.version.period) ? t('per.' + st.version.period) : '';
    let when = '';
    if (st.state === 'needAnchor') when = t('ben.needAnchor');
    else if (st.state === 'firstYear') when = st.resets ? t('ben.firstYear', { date: soon(st.resets) }) : '';
    else if (st.state === 'available') when = t('ben.available');
    else if (st.state === 'cooldown') when = st.resets ? t('ben.cooldown', { date: soon(st.resets) }) : '';
    else if (st.resets) when = t('ben.resetsIn', { date: soon(st.resets), n: st.daysLeft });
    // 最后一期（以后就没有这个福利了）、有截止日的一次性福利：写哪天结束
    else if (st.ends && st.daysLeft != null) when = t('ben.endsIn', { date: soon(st.ends), n: st.daysLeft });
    return [per, when].filter(Boolean).join(' · ');
  }
  /**
   * 券的一行（免费房晚、同伴票：一张张记的）：右边能用几张；下面多久发一次 · 最早哪张哪天到期（没有能用的：这一期预计还有几张没记收到、
   * 开卡那一年什么时候才发）。不画进度条：券按自己的到期日，不按这一期
   */
  function voucherBenRow(c, st) {
    const name = benName(st), fid = 'ben-' + st.def.key, now = today();
    const open = vouchersOf(ctx.state, c.id, st.def.key, now).filter(v => voucherState(v, now) === 'open');
    const per = st.version && CATALOG_PERIODS.includes(st.version.period) ? t('per.' + st.version.period) : '';
    const first = open.find(v => isDay(v.expires));
    const p = voucherPeriod(ctx.state, c, st.def, now);
    const when = open.length ? (first ? t('vch.cardOpen', { date: soon(first.expires) }) : '')
      : p.missing > 0 ? t('vch.missing', { n: p.missing })
        : st.state === 'firstYear' && st.resets ? t('ben.firstYear', { date: soon(st.resets) }) : st.state === 'needAnchor' ? t('ben.needAnchor') : '';
    return h('li', null, h('button.group-row.cd-ben', { type: 'button', dataset: { fid }, onclick: () => openBen(c.id, st.def.key, fid) },
      h('span.cd-ben-main', null,
        h('span.cd-ben-top', null,
          h('span.cd-ben-name', null, name, st.def.source === 'extra' ? [' ', h('span.tag.cd-tag', null, t('card.custom'))] : null),
          h('span.cd-ben-left.num' + (open.length ? '' : '.done'), null, open.length ? t('vch.left', { n: open.length }) : t('vch.leftNone'))),
        h('span.cd-ben-sub', null, [per, when].filter(Boolean).join(' · ')),
        st.def.source === 'extra' ? null : pendingEl(pendingOf(product(c.product), 'benefit:' + st.def.key, lang)))));
  }
  /**
   * 按每一笔合格预订算的一行（Aspire 的 Property Credit）：右边「每笔最多 $100」；下面「按每笔合格预订 · 今年记了几笔、共多少」。
   * 不画进度条、不写「还剩」：不是一年的额度
   */
  function perUseRow(c, st) {
    const name = benName(st), fid = 'ben-' + st.def.key, year = today().slice(0, 4);
    const mine = st.uses.filter(u => String(u.date).slice(0, 4) === year);
    const sum = mine.reduce((n, u) => n + (Number(u.amount) || 0), 0);
    const used = mine.length ? t('ben.perUseYear', { n: mine.length, amount: amountText(Math.round(sum * 100) / 100, st.unit) }) : t('ben.perUseNone');
    return h('li', null, h('button.group-row.cd-ben', { type: 'button', dataset: { fid }, onclick: () => openBen(c.id, st.def.key, fid) },
      h('span.cd-ben-main', null,
        h('span.cd-ben-top', null,
          h('span.cd-ben-name', null, name),
          h('span.cd-ben-left.num', null, t('ben.perUseCap', { amount: amountText(st.cap, st.unit) }))),
        h('span.cd-ben-sub', null, [t('per.perUse'), used, st.ends && st.daysLeft != null ? t('ben.endsIn', { date: soon(st.ends), n: st.daysLeft }) : ''].filter(Boolean).join(' · ')),
        pendingEl(pendingOf(product(c.product), 'benefit:' + st.def.key, lang)))));
  }
  /** 一行（整行是按钮）：福利名和右边还剩多少；下面多久重置 · 哪天重置；再下面进度条。不知道周年日的算不出这一期：不写还剩、不画进度条 */
  function benRow(c, st) {
    if (isVoucherDef(st.def)) return voucherBenRow(c, st);
    if (st.state === 'perUse') return perUseRow(c, st);
    const name = benName(st), fid = 'ben-' + st.def.key, anchorless = st.state === 'needAnchor' || st.state === 'firstYear';
    return h('li', null, h('button.group-row.cd-ben', { type: 'button', dataset: { fid }, onclick: () => openBen(c.id, st.def.key, fid) },
      h('span.cd-ben-main', null,
        h('span.cd-ben-top', null,
          h('span.cd-ben-name', null, name, st.def.source === 'extra' ? [' ', h('span.tag.cd-tag', null, t('card.custom'))] : null),
          anchorless ? null : h('span.cd-ben-left.num' + (hasLeft(st) ? '' : '.done'), null, leftText(st))),
        h('span.cd-ben-sub', null, benWhen(st)),
        st.def.source === 'extra' ? null : pendingEl(pendingOf(product(c.product), 'benefit:' + st.def.key, lang)),
        anchorless ? null : usageMeter(name, st))));
  }
  /** 「管理」时的一行：资料库的「隐藏」；自己加的「编辑」「删除」。按钮带名字（读屏念「隐藏「机票额度」」） */
  function manageRow(c, st, next) {
    const name = benName(st), key = st.def.key;
    const acts = st.def.source === 'extra'
      ? [h('button.btn.small', { type: 'button', 'aria-label': t('card.extraEditName', { name }), dataset: { fid: 'x-edit-' + key }, onclick: () => extraSheet(key) }, t('common.edit')),
        h('button.btn.small.danger', { type: 'button', 'aria-label': t('card.extraDelName', { name }), dataset: { fid: 'x-del-' + key }, onclick: () => dropExtra(key, name, next) }, t('common.delete'))]
      : [h('button.btn.small', { type: 'button', 'aria-label': t('card.benHideName', { name }), dataset: { fid: 'hide-' + key },
        onclick: () => act(next, () => ctx.mutate(s => setHidden(s, id, key, true, Date.now()), { undoLabel: t('ben.hidden', { name }) })) }, t('card.benHide'))];
    return h('li', null, h('div.group-row.cd-ben.cd-ben-edit', null,
      h('span.cd-ben-main', null, h('span.cd-ben-name', null, name, st.def.source === 'extra' ? [' ', h('span.tag.cd-tag', null, t('card.custom'))] : null), h('span.cd-ben-sub', null, benWhen(st))),
      h('span.cd-ben-acts', null, acts)));
  }
  /** 删掉自己加的福利：先问（和记一笔的面板里一样；记过的几笔留着），10 秒内能撤销 */
  async function dropExtra(key, name, next) {
    const ok = await ctx.confirm({ title: t('ben.removeExtraQ', { name }), message: t('ben.removeExtraMsg'), confirmLabel: t('common.delete'), danger: true });
    if (!ok || leaving) return;
    act(next, () => ctx.mutate(s => removeExtra(s, id, key, Date.now()), { undoLabel: t('ben.extraRemoved', { name }) }));
  }
  /** 「管理」里这一行的按钮带的 data-fid（这一行没了以后焦点给下一行的同一个按钮） */
  const manageFid = (st) => (st.def.source === 'extra' ? 'x-edit-' : 'hide-') + st.def.key;

  function benSec(c) {
    if (c.status === 'closed') {
      // 关掉的卡：不再算「这一期」（福利页、概览也不列了），只淡淡地列出以前用过的
      const past = pastUses(c);
      return sec(t('card.h.ben'), [
        h('p.cd-note', null, t('card.benClosed')),
        // 点一笔打开那一项的面板：以前每一期、记错日子的那几笔都能改、能删
        past.length ? h('ul.group.cd-list.cd-past', { 'aria-label': t('card.h.past') }, past.map(p => h('li', null, h('button.group-row.cd-past-row', { type: 'button',
          dataset: { fid: 'past-' + p.id }, onclick: () => openBen(c.id, p.key, 'past-' + p.id) },
          h('span.cd-past-name', null, p.name), h('span.cd-past-when.num', null, p.when))))) : null,
      ], { id: 'ben' });
    }
    const now = today();
    const rows = cardStatuses(ctx.state, c, now);
    const hidden = cardStatuses(ctx.state, c, now, { hidden: true });
    const ended = endedStatuses(ctx.state, c, now);
    if (!rows.length) ui.manage = false;
    const manageBtn = rows.length ? h('button.link-btn.cd-manage', { type: 'button', dataset: { fid: 'cd-manage' },
      onclick: () => { ui.manage = !ui.manage; redraw('cd-manage'); } }, t(ui.manage ? 'card.benDone' : 'card.benManage')) : null;
    const items = rows.map((st, i) => {
      if (!ui.manage) return benRow(c, st);
      // 隐藏、删掉以后焦点给下一行（没有就上一行；整组都没了：隐藏的给「已隐藏」，删掉的给「添加自定义福利」）
      const other = rows[i + 1] || rows[i - 1];
      return manageRow(c, st, other ? manageFid(other) : st.def.source === 'extra' ? 'cd-add-x' : 'cd-hidden');
    });
    // 「添加自定义福利」是这一组的最后一行（和 iOS 设置里「添加…」一样）；一项都没有时这一组只有它
    items.push(h('li', null, h('button.group-row.cd-add-x', { type: 'button', dataset: { fid: 'cd-add-x' }, onclick: () => extraSheet(null) }, icon('plus'), h('span', null, t('card.addExtra')))));
    return sec(t('card.h.ben'), [
      rows.length ? null : h('p.cd-note', null, t('card.benNone')),
      // AU 副卡：额度是主卡账户的，福利页、概览不算它（core/benefits.js 的 allStatuses），这里说一句
      c.au && rows.length ? h('p.cd-note', null, t('card.benAU')) : null,
      h('ul.group.cd-list.cd-bens', { 'aria-label': t('card.h.ben') }, items),
      ended.length ? endedPart(c, ended) : null,
      hidden.length ? hiddenPart(hidden) : null,
    ], { id: 'ben', action: manageBtn });
  }
  /** 已经结束的福利（资料库写了结束、产品变更以前那张卡的）：收着；点一项打开面板看以前每一期、改记过的，不写还剩多少 */
  function endedPart(c, ended) {
    const label = t('card.endedN', { n: ended.length });
    return h('div.cd-hidden.cd-ended', null,
      h('button.sec-toggle', { type: 'button', 'aria-expanded': String(ui.endedOpen), dataset: { fid: 'cd-ended' },
        onclick: () => { ui.endedOpen = !ui.endedOpen; redraw('cd-ended'); } },
      icon('chev', { cls: 'sec-chev' }), h('span', null, label)),
      ui.endedOpen ? h('ul.group.cd-list.cd-ended-list', { 'aria-label': label }, ended.map(st => {
        const fid = 'ended-' + st.def.key;
        return h('li', null, h('button.group-row.cd-ben', { type: 'button', dataset: { fid }, onclick: () => openBen(c.id, st.def.key, fid) },
          h('span.cd-ben-main', null, h('span.cd-ben-name', null, benName(st)), h('span.cd-ben-sub', null, st.ends ? t('ben.endedOn', { date: day(st.ends) }) : t('ben.ended')))));
      })) : null);
  }
  function hiddenPart(hidden) {
    return h('div.cd-hidden', null,
      h('button.sec-toggle', { type: 'button', 'aria-expanded': String(ui.hiddenOpen), dataset: { fid: 'cd-hidden' },
        onclick: () => { ui.hiddenOpen = !ui.hiddenOpen; redraw('cd-hidden'); } },
      icon('chev', { cls: 'sec-chev' }), h('span', null, t('card.hiddenN', { n: hidden.length }))),
      ui.hiddenOpen ? h('ul.group.cd-list.cd-hidden-list', { 'aria-label': t('card.hiddenN', { n: hidden.length }) }, hidden.map(st => {
        const name = benName(st), key = st.def.key;
        // 重新追踪以后它回到上面的列表里：焦点跟过去（「管理」开着是它的「隐藏」，不然是它那一行）
        return h('li', null, h('div.group-row.cd-ben.cd-ben-edit', null,
          h('span.cd-ben-main', null, h('span.cd-ben-name', null, name), h('span.cd-ben-sub', null, benWhen(st))),
          h('button.btn.small', { type: 'button', 'aria-label': t('card.unhideName', { name }), dataset: { fid: 'unhide-' + key },
            onclick: () => act((ui.manage ? 'hide-' : 'ben-') + key, () => ctx.mutate(s => setHidden(s, id, key, false, Date.now()), { undoLabel: t('ben.unhidden', { name }) })) }, t('card.unhide'))));
      })) : null);
  }
  /** 关掉的卡以前用过的：每一笔（新的在前）「名字」和「日期 · 金额」；福利已经找不到的（自己加的删掉了）不列 */
  function pastUses(c) {
    const out = [];
    for (const def of [...benefitDefs(c), ...benefitDefs(c, { hidden: true })]) {
      const v = def.versions[def.versions.length - 1];
      const name = benefitName(v, lang);
      const unit = !!v && v.value == null && v.count != null ? 'count' : 'usd';
      for (const u of usesOf(ctx.state, c.id, def.key)) out.push({ id: u.id, key: def.key, date: u.date, name, when: [day(u.date), amountText(u.amount, unit)].join(' · ') });
    }
    return out.sort((a, b) => cmpDay(b.date, a.date));
  }

  /** 自己加的福利：新加（key 是 null）或者改一项（名字、每期多少美元或几张、多久重置、备注） @param {string | null} key */
  function extraSheet(key) {
    const c = card();
    if (!c) return;
    const x = key ? (Array.isArray(c.extra) ? c.extra : []).find(e => e.key === key) : null;
    if (key && !x) return;
    const startUnit = x && x.value == null && x.count != null ? 'count' : 'usd';
    let unit = startUnit;
    const startAmount = x ? String((unit === 'count' ? x.count : x.value) ?? '') : '';
    const startName = x ? String(x.name || '') : '', startNote = x ? String(x.note || '') : '';
    const name = h('input', { type: 'text', value: startName, maxlength: 80, placeholder: t('card.xNamePh'), autocomplete: 'off', dataset: { fid: 'x-name' } });
    const amount = h('input', { type: 'text', value: startAmount, autocomplete: 'off', dataset: { fid: 'x-amount' } });
    const units = ['usd', 'count'].map(u => h('button', { type: 'button', dataset: { u, fid: 'x-unit-' + u },
      onclick: () => { unit = u; paintUnit(); showErr(rows.amount, null); amount.focus(); } }, t(u === 'usd' ? 'card.xUsd' : 'card.xCount')));
    function paintUnit() {
      for (const b of units) { const on = b.dataset.u === unit; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      voucherRow.hidden = unit !== 'count';
      amount.setAttribute('inputmode', unit === 'usd' ? 'decimal' : 'numeric');
      amount.setAttribute('placeholder', unit === 'usd' ? '$10' : '1');
    }
    const startPeriod = x && PERIODS.includes(x.period) ? x.period : 'year';
    const period = h('select.f-in', { dataset: { fid: 'x-period' } }, PERIODS.map(p => h('option', { value: p, selected: p === startPeriod }, t('per.' + p))));
    period.value = startPeriod;
    const note = h('input', { type: 'text', value: startNote, maxlength: 200, placeholder: t('card.xNotePh'), autocomplete: 'off', dataset: { fid: 'x-note' } });
    // 按张数的可以选「一张张记」（每张券有自己的签发日、到期日：core/vouchers.js），按美元的没有这一项
    const startVoucher = !!(x && x.voucher === true);
    const voucherBox = h('input', { type: 'checkbox', checked: startVoucher, dataset: { fid: 'x-voucher' } });
    const voucherRow = h('div.f-row.ed-check-row', null, h('label.ed-check', null, voucherBox, h('span', null, t('card.xVoucher'))), h('p.f-help', null, t('card.xVoucherHelp')));
    const rows = {
      name: field(t('card.xName'), name),
      amount: field(t('card.xAmount'), amount, { wrap: h('div.cd-x-amount', null, h('div.seg.cd-x-seg', { role: 'group', 'aria-label': t('card.xUnit') }, units), amount) }),
      period: field(t('card.xPeriod'), period, { help: t('per.' + startPeriod + 'Long') }),
      note: field(t('card.xNote'), note),
    };
    // 多久重置下面那一句跟着选的变（「每季度重置（1/1、4/1、7/1、10/1）」）
    period.addEventListener('change', () => {
      const help = rows.period.querySelector('.f-help');
      if (help && PERIODS.includes(period.value)) help.textContent = t('per.' + period.value + 'Long');
      showErr(rows.period, null);
    });
    name.addEventListener('input', () => showErr(rows.name, null));
    amount.addEventListener('input', () => showErr(rows.amount, null));
    for (const el of [name, amount, note]) el.addEventListener('keydown', onEnter(() => save()));
    paintUnit();

    const input = () => ({ name: name.value, value: unit === 'usd' ? amount.value : '', count: unit === 'count' ? amount.value : '', period: period.value, note: note.value,
      voucher: unit === 'count' && !!voucherBox.checked });
    const dirty = () => name.value !== startName || amount.value !== startAmount || period.value !== startPeriod || note.value !== startNote || unit !== startUnit
      || (unit === 'count' && !!voucherBox.checked !== startVoucher);
    /** @type {any} */
    let sh = null;
    function save() {
      const f = input();
      const err = validateExtra(f);
      for (const r of Object.values(rows)) showErr(r, null);
      if (err) {
        // core 的错误键（ben.err.*）就是要显示的话；放在出错的那一格下面。选了「张数」却没填：说张数，不说「填每期的额度」
        const which = err === 'ben.err.name' ? 'name' : err === 'ben.err.period' ? 'period' : 'amount';
        showErr(rows[which], which === 'amount' && unit === 'count' ? 'ben.err.count' : err);
        rows[which].control.focus();
        return;
      }
      sh.close();
      if (x) { ctx.mutate(s => updateExtra(s, id, x.key, { name: f.name, value: unit === 'usd' ? f.value : null, count: unit === 'count' ? f.count : null, period: f.period, note: f.note, voucher: f.voucher }, Date.now())); return; }
      // 新加的那一项：重画以后焦点给它（读屏念出刚加的这一行）。mutate 通知的重画在微任务里，排在这一句后面
      const added = ctx.mutate(s => addExtra(s, id, f, Date.now()));
      if (added) act((ui.manage ? 'x-edit-' : 'ben-') + added.key, () => {});
    }
    sh = ctx.sheet(h('div.form.cd-form', null, rows.name, rows.amount, voucherRow, rows.period, rows.note), {
      title: t(x ? 'card.editExtra' : 'card.addExtra'), cls: 'cd-sheet',
      foot: [h('button.btn', { type: 'button', onclick: () => sh.close() }, t('common.cancel')),
        h('button.btn.primary', { type: 'button', dataset: { fid: 'x-save' }, onclick: save }, t(x ? 'common.save' : 'card.xAdd'))],
      beforeClose: discardGuard(ctx, dirty, () => sh),
      onClose: () => { if (openSheet === sh) openSheet = null; },
    });
    openSheet = sh;
    name.focus();
  }

  // ---------- 权益、攒点、花点、提示、申卡规则 ----------
  const bullets = (list, cls = '') => h('ul.cd-bullets' + cls, null, list.map(x => h('li', null, text(x, lang))));
  function perksSec(prod) {
    const perks = prod && Array.isArray(prod.perks) ? prod.perks : [];
    if (!perks.length) return null;
    // 其他权益：有用但不按额度追踪的（会籍、保险、酒店待遇、礼宾……），资料库写的一句一项；会影响怎么用的待确认写在那一项旁边。
    // 后台核对用的官方完整清单（src/data/coverage.js）不在卡片页上
    const all = pendingOf(prod, 'perks', lang);
    return sec(t('card.h.perks'), h('div.card.cd-prose', null,
      h('ul.cd-bullets', null, perks.map((x, i) => { const p = pendingEl(pendingOf(prod, 'perk:' + i, lang)); return h('li', null, text(x, lang), p ? [' ', p] : null); })),
      all.length ? h('p.cd-pending-all', null, pendingEl(all)) : null),
    { id: 'perks' });
  }
  /**
   * 每期自己填类别的那一条、有上限的那一条下面的一行：这一期填了什么（激活了没有）/ 还没填，这一期记了花多少 / 没记；右边「填这一期」「记一下」
   * @param {any} c @param {any} r earnRows 的一行
   */
  function earnExtra(c, r) {
    const now = today(), name = r.rule.note ? text(r.rule.note, lang) : t('cat.' + (r.rule.cats[0] || 'other'));
    const out = [];
    if (r.pick) {
      const p = r.pick.pick, cats = p ? listJoin(p.cats.map(k => t('cat.' + k)), lang) : '';
      const range = r.pick.win ? rangeText(r.pick.win, lang, now) : '';
      const line = r.rule.pick.keep ? (p ? t('earn.pickKeep', { cats, date: day(p.start) }) : t('earn.pickKeepNone'))
        : p ? t('earn.pickNow', { range, cats }) : t('earn.pickNone', { range });
      const act = p && r.rule.pick.activate ? t('earn.active.' + p.active) : '';
      const fid = 'ep-' + r.rule.key;
      out.push(h('div.cd-earn-do' + (p && (!r.rule.pick.activate || p.active === 'yes') ? '' : '.todo'), null,
        h('span.cd-earn-do-t', null, [line, act].filter(Boolean).join(' · ')),
        h('button.btn.small', { type: 'button', 'aria-label': t('earn.pickSetName', { what: name }), dataset: { fid },
          onclick: () => { openSheet = openPickSheet(ctx, id, r.rule.key, { today: now, onClose: () => { openSheet = null; setTimeout(() => focusFid(fid), 0); } }); } },
        t(p ? 'earn.pickChange' : 'earn.pickSet'))));
    }
    if (r.cap && (r.cap.win || r.cap.userPeriod)) {
      // 账单年度这种起止要照账单填的：没填（或者填的那一期过去了）写「起止日期待确认」，按钮是去填
      const range = r.cap.win ? rangeText(r.cap.win, lang, now) : '';
      const line = r.cap.pending ? t('earn.capPendingNow', { per: t('earn.per.' + r.cap.per) })
        : r.cap.spent != null && !r.cap.full ? t('earn.capNow', { range, spent: fmtUsd(r.cap.spent), left: fmtUsd(/** @type {number} */ (r.cap.left)) })
          : r.cap.full ? t('earn.capFullNow', { range }) : t('earn.capNone', { range });
      const fid = 'ecap-' + r.cap.key + '-' + r.rule.key;
      out.push(h('div.cd-earn-do' + (r.cap.pending ? '.todo' : ''), null, h('span.cd-earn-do-t', null, line),
        h('button.btn.small', { type: 'button', 'aria-label': t('earn.capLogName', { what: name }), dataset: { fid },
          onclick: () => { openSheet = openCapSheet(ctx, id, r.cap.key, { today: now, onClose: () => { openSheet = null; setTimeout(() => focusFid(fid), 0); } }); } },
        t(r.cap.pending ? 'earn.capFill' : 'earn.capLog'))));
    }
    return out;
  }
  function earnSec(c, prod) {
    const rows = earnRows(ctx.state, c, today());
    // 资料库还没确认怎么攒点（商店卡宣传的折扣条款没读全这种）：说一句，不参与「用哪张卡」
    if (!rows.length) return prod && !(prod.earn || []).length ? sec(t('card.h.earn'), h('p.cd-lead', null, t('card.earnUnknown')), { id: 'earn' }) : null;
    const prog = program(prod.program);
    const cash = !!prog && prog.unit === 'cash';
    const cpp = prog ? cppOf(ctx.state, prod.program) : null;
    const boost = c.boost > 0 ? c.boost : 0;
    const lead = h('p.cd-lead', null,
      prog ? h('span.cd-prog', null, text(prog.name, lang)) : null,
      // 估值能在设置里改：点了去「积分估值」；返现的每点就是 1¢，不让改，只说一句
      prog && !cash && cpp != null ? [' · ', h('a.cd-cpp', { href: '#/settings/values', onclick: linkTo(ctx, '/settings/values'), dataset: { fid: 'cd-cpp' } }, t('card.cppAt', { cpp: fmtNum(cpp) + '¢' }))] : null,
      cash ? [' · ', t('card.cashLead')] : null);
    const list = h('ul.group.cd-list.cd-earn', { 'aria-label': t('card.h.earn') }, rows.map(r => {
      const note = r.rule.note ? text(r.rule.note, lang) : '', cap = r.rule.cap ? text(r.rule.cap, lang) : '';
      // 返现 3% 就是每美元 3¢：只有加成以后才另外写值多少
      const cents = r.cents != null && (r.unit !== 'pct' || boost) ? fmtCents(r.cents) : '';
      // 每美元值多少放在类别那一行的右边：条件、上限下面整行都能用，窄屏上不折成好几行
      return h('li', null, h('div.group-row.cd-earn-row', null,
        h('span.cd-rate.num', null, fmtTimes(r.rate, r.unit === 'pct' ? 'cash' : 'pt')),
        h('span.cd-earn-main', null,
          h('span.cd-earn-top', null,
            // 每期自己填的那条没有固定的类别：写它是轮换的还是自选的（这一期是哪几类在下面那一行）
            h('span.cd-earn-cats', null, r.rule.pick ? t('earn.kind.' + r.rule.pick.kind) : listJoin(r.rule.cats.map(k => t('cat.' + k)), lang),
              r.rule.portal ? [' ', h('span.tag.cd-tag', null, t('card.portal'))] : null),
            cents ? h('span.cd-cents.num', null, t('card.perDollar', { c: cents })) : null),
          note ? h('span.cd-earn-note', null, note) : null,
          cap ? h('span.cd-earn-note', null, cap) : null,
          pendingEl(pendingOf(prod, 'earn:' + (r.rule.key || prod.earn.indexOf(r.rule)), lang)),
          earnExtra(c, r))));
    }));
    return sec(t('card.h.earn'), [lead, boost ? h('p.cd-lead.cd-boost', null, t('card.boostLine', { n: fmtNum(boost) })) : null, list], { id: 'earn' });
  }
  /**
   * 没连资料库的卡：自己写怎么攒点（攒的是哪种积分、每一条：倍数和哪些消费，点了改），最后一行「添加攒点规则」。
   * 没写、没选积分的说一句不参与「用哪张卡」的比较
   */
  function ownEarnSec(c) {
    const rows = earnRows(ctx.state, c, today());
    const progKey = programOf(c), prog = program(progKey);
    const select = h('select.f-in.cd-prog-sel', { dataset: { fid: 'cd-prog' }, 'aria-label': t('earn.program'), onchange: () => {
      const v = select.value;
      act('cd-prog', () => ctx.mutate(s => setProgram(s, id, v, Date.now()), { undoLabel: v ? t('earn.programSaved', { name: text(PROGRAMS[v].name, lang) }) : '' }));
    } }, [h('option', { value: '', selected: !progKey }, t('earn.programNone')),
      ...Object.keys(PROGRAMS).map(k => h('option', { value: k, selected: k === progKey }, text(PROGRAMS[k].name, lang)))]);
    select.value = progKey;
    const items = rows.map(r => {
      const what = `${fmtTimes(r.rate, r.unit === 'pct' ? 'cash' : 'pt')} ${listJoin(r.rule.cats.map(k => t('cat.' + k)), lang)}`;
      const fid = 'er-' + r.rule.key;
      return h('li', null, h('button.group-row.cd-earn-row.cd-own-rule', { type: 'button', 'aria-label': t('earn.editRule', { what }), dataset: { fid },
        onclick: () => { openSheet = openRuleSheet(ctx, id, r.rule.key, { onClose: () => { openSheet = null; setTimeout(() => focusFid(fid) || focusFid('er-add'), 0); } }); } },
        h('span.cd-rate.num', null, fmtTimes(r.rate, r.unit === 'pct' ? 'cash' : 'pt')),
        h('span.cd-earn-main', null,
          h('span.cd-earn-top', null, h('span.cd-earn-cats', null, listJoin(r.rule.cats.map(k => t('cat.' + k)), lang))),
          r.rule.note ? h('span.cd-earn-note', null, text(r.rule.note, lang)) : null)));
    });
    items.push(h('li', null, h('button.group-row.cd-add-x', { type: 'button', dataset: { fid: 'er-add' },
      onclick: () => { openSheet = openRuleSheet(ctx, id, null, { onClose: () => { openSheet = null; }, onAdded: k => act('er-' + k, () => {}) }); } },
    icon('plus'), h('span', null, t('earn.addRule')))));
    const note = !rows.length ? t('earn.ownNone') : !prog ? t('earn.programNeed') : '';
    return sec(t('card.h.earn'), [
      h('p.cd-lead', null, t('earn.ownLead')),
      h('div.f-row.cd-prog-row', null, h('span.f-label', null, t('earn.program')), select),
      note ? h('p.cd-note', null, note) : null,
      h('ul.group.cd-list.cd-earn', { 'aria-label': t('card.h.earn') }, items),
    ], { id: 'earn' });
  }
  /** 写明了起止的限时活动（今天还在的）：有实际期限，不跟着参考资料收起来 @param {any} prod */
  function promosOf(prod) {
    const prog = prod ? program(prod.program) : null;
    return prog ? (Array.isArray(prog.promos) ? prog.promos : []).filter(p => isDay(p.until) && cmpDay(p.until, today()) >= 0 && !(isDay(p.from) && cmpDay(p.from, today()) > 0)) : [];
  }
  /** 这张卡写明了期限的提示（资料库的 timed：「到 2027 年 9 月 30 日都是 10x」）：还没过期的；字里已经写着日子，不另加「到哪天」 @param {any} prod */
  const timedOf = prod => (prod && Array.isArray(prod.timed) ? prod.timed : []).filter((/** @type {any} */ x) => isDay(x.until) && cmpDay(x.until, today()) >= 0);
  // 有实际期限的不跟着「怎么花点」「提示」收起来
  function promosSec(prod) {
    const promos = promosOf(prod), timed = timedOf(prod);
    if (!promos.length && !timed.length) return null;
    return sec(t('card.h.promos'), h('div.card.cd-prose.cd-promos', null, h('ul.cd-bullets', null,
      timed.map((/** @type {any} */ x) => h('li', null, text(x.text, lang))),
      promos.map(p => h('li', null, text(p.name, lang), ' ', h('span.cd-promo-until', null, t('card.promoUntil', { date: day(p.until) })))))), { id: 'promos' });
  }
  /** 参考资料收起来（ui/parts.js 的 fold）：开着没有记在 ui.fold 里，重画以后还是那样；里面有待确认的，收起时组名旁边说一句 */
  const foldSec = (/** @type {string} */ key, /** @type {string} */ title, /** @type {any} */ body, pending = false) =>
    fold(title, body, { id: key, open: !!ui.fold[key], onToggle: v => { ui.fold[key] = v; }, mark: pending ? t('card.foldPending') : '' });
  function redeemSec(prod) {
    const prog = program(prod.program);
    if (!prog) return null;
    const ways = Array.isArray(prog.redeem) ? prog.redeem : [];
    const partners = Array.isArray(prog.partners) ? prog.partners : [];
    const tips = Array.isArray(prog.tips) ? prog.tips : [];
    // 过期规则（写了的才有：没写 = 还没核对，不是不会过期）
    if (!ways.length && !partners.length && !tips.length && !prog.expiry) return null;
    const pending = Array.isArray(prog.pending) && prog.pending.some((/** @type {any} */ p) => p && /^(redeem:|partners$|expiry$)/.test(String(p.on)));
    return foldSec('redeem', t('card.h.redeem'), [
      // 每点值多少是估算：展开以后最前面说一句（不再每节下面写来源，这句是对内容本身的提醒）
      ways.some((/** @type {any} */ w) => w.value) ? h('p.cd-note.cd-redeem-note', null, t('card.src.redeemEst')) : null,
      ways.length ? h('ul.group.cd-list.cd-redeem', { 'aria-label': t('card.h.redeem') }, ways.map((w, i) => h('li', null, h('div.group-row.cd-rd', null,
        h('span.cd-rd-main', null, h('span.cd-rd-name', null, text(w.name, lang)), w.note ? h('span.cd-rd-note', null, text(w.note, lang)) : null, pendingEl(pendingOf(prog, 'redeem:' + i, lang))),
        w.value ? h('span.cd-rd-val.num', null, text(w.value, lang)) : null)))) : null,
      partners.length ? h('div.cd-partners-wrap', null, h('h3.cd-subh', null, t('card.h.partners')),
        h('ul.cd-partners', { 'aria-label': t('card.h.partners') }, partners.map(p => h('li.cd-partner', null, p))), pendingEl(pendingOf(prog, 'partners', lang))) : null,
      prog.expiry ? h('div.cd-expiry', null, h('h3.cd-subh', null, t('card.h.expiry')), h('div.card.cd-prose', null, h('p.cd-expiry-text', null, text(prog.expiry, lang), pendingOf(prog, 'expiry', lang).length ? [' ', pendingEl(pendingOf(prog, 'expiry', lang))] : null))) : null,
      tips.length ? h('div.card.cd-prose.cd-prog-tips', null, bullets(tips)) : null,
    ], pending);
  }
  // 提示多是用卡经验：这一句放在展开以后的最前面（不再每节下面写一行来源）
  function tipsSec(prod) {
    const tips = prod && Array.isArray(prod.tips) ? prod.tips : [];
    return tips.length ? foldSec('tips', t('card.h.tips'), [h('p.cd-note.cd-tips-note', null, t('card.src.tips')), h('div.card.cd-prose', null, bullets(tips))]) : null;
  }
  /** 发卡行的申卡规则：资料库里没有这张卡、但写的发卡行认得出（「Barclays」「Synchrony」）也写 */
  function rulesSec(c, prod) {
    const key = prod ? prod.issuer : issuerKeyOf(c);
    const iss = issuer(key);
    const rules = iss && Array.isArray(iss.rules) ? iss.rules : [];
    // 每条前面标是哪一种：条款、正式公告写的，和论坛经验、估算分开（经验不是发卡行的保证）
    const items = rules.map(r => h('li.cd-rule', null, RULE_TONE[r.kind] ? pill(t('card.rule.' + r.kind), RULE_TONE[r.kind], { cls: 'cd-rule-kind' }) : null,
      h('span.cd-rule-text', null, text(r.text, lang))));
    // 每条前面的「条款 / 公告 / 经验」标签已经说明是哪一种，不再另写一句
    return rules.length ? foldSec('rules', t('card.h.rules', { issuer: iss.short || iss.name }), h('div.card.cd-prose', null, h('ul.cd-bullets.cd-rules', null, items))) : null;
  }
  function noCatalogSec() {
    return h('section.sec.cd-nocat', { id: 'sec-nocat' }, h('div.card.cd-nocat-card', null, icon('info'),
      h('p', null, t('card.noCatalog'), ' ', h('a.cd-nocat-edit', { href: '#' + path + '/edit', onclick: linkTo(ctx, path + '/edit') }, t('common.edit')))));
  }

  // ---------- 笔记、提醒 ----------
  function notesSec(c) {
    const notes = String(c.notes || '');
    return notes.trim() ? sec(t('card.h.notes'), h('div.card.cd-notes', null, notes), { id: 'notes' }) : null;
  }
  /** 提醒：日期 + 字；没做完的在前（按日期），做完的划掉放后面；到了还没做的写「到了」（概览里也会列） */
  function remSec(c) {
    const now = today();
    const list = (Array.isArray(c.reminders) ? c.reminders : []).filter(r => r && (String(r.text || '').trim() || r.date))
      .slice().sort((a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1) || cmpDay(a.date, b.date));
    if (!list.length) return null;
    return sec(t('card.h.rem'), h('ul.group.cd-list.cd-rems', { 'aria-label': t('card.h.rem') }, list.map(r => {
      const due = !r.done && isDay(r.date) && r.date <= now;
      return h('li', null, h('div.group-row.cd-rem' + (r.done ? '.done' : ''), null,
        h('span.cd-rem-date.num', null, isDay(r.date) ? soon(r.date) : String(r.date || '')),
        h('span.cd-rem-text', null, String(r.text || ''), r.done ? h('span.sr-only', null, t('card.remDone')) : null),
        due ? pill(t('card.remDue'), 'warn') : null));
    })), { id: 'rem' });
  }

  // ---------- 可能有的福利：只有部分持卡人才有的（某一批开户 / 升级的、限时活动、个人定向），确认了才追踪 ----------
  function maybeSec(c) {
    if (c.status === 'closed') return null;
    const all = optStatuses(ctx.state, c, today());
    if (!all.length) return null;
    const pending = all.filter(st => st.state === 'optIn'), no = all.filter(st => st.state === 'optOut');
    const row = (st, yes) => {
      const v = st.version || {}, name = benName(st), key = st.def.key;
      const who = t('card.who.' + (v.who || 'cohort')) + (v.who === 'promo' && isDay(v.until) ? ' · ' + t('card.whoUntil', { date: soon(v.until) }) : '');
      const cond = v.cond ? text(v.cond, lang) : '';
      const btn = (fid, label, val, undo) => h('button.btn.small' + (val ? '.primary' : ''), { type: 'button', 'aria-label': label + '：' + name, dataset: { fid },
        onclick: () => act('lp-title', () => ctx.mutate(s => setOpt(s, id, key, val, Date.now()), { undoLabel: t(undo, { name }) })) }, label);
      return h('li.rv-item', null,
        h('p.rv-name', null, name),
        h('p.small.muted', null, [who, cond].filter(Boolean).join(' · ')),
        h('div.rv-acts', null, yes
          ? [btn('opt-yes-' + key, t('card.optYes'), true, 'card.optYesDone'), btn('opt-no-' + key, t('card.optNo'), false, 'card.optNoDone')]
          : [btn('opt-back-' + key, t('card.optUndo'), true, 'card.optYesDone')]));
    };
    return sec(t('card.h.maybe'), [
      pending.length ? h('p.cd-note', null, t('card.maybeLead')) : null,
      pending.length ? h('ul.rv-list', { 'aria-label': t('card.h.maybe') }, pending.map(st => row(st, true))) : null,
      no.length ? h('div.cd-hidden', null,
        h('button.sec-toggle', { type: 'button', 'aria-expanded': String(ui.noOpen), dataset: { fid: 'cd-opt-no' }, onclick: () => { ui.noOpen = !ui.noOpen; redraw('cd-opt-no'); } },
          icon('chev', { cls: 'sec-chev' }), h('span', null, t('card.optNoneN', { n: no.length }))),
        ui.noOpen ? h('ul.rv-list', null, no.map(st => row(st, false))) : null) : null,
    ], { id: 'maybe' });
  }

  // ---------- 资料变动：资料库里这张卡的年费、福利、攒点、兑换有过的重要变化 ----------
  function catChangesSec(prod) {
    const list = productChanges(prod).slice(0, 6);
    if (!list.length) return null;
    return foldSec('catchanges', t('card.h.catChanges'), h('ul.group.cd-list.cd-changes', { 'aria-label': t('card.h.catChanges') }, list.map(x => h('li', null, h('div.group-row.cd-change', null,
      h('span.cd-change-date.num', null, day(x.date)), h('span.cd-change-main', null, text(x.what, lang)))))));
  }

  // ---------- 最下面：资料来源与核对详情（收起来的，点开看）：这张卡、积分计划、发卡行各用自己的核对记录和出处，不混日子 ----------
  /** 出处链接（新标签页打开；只认 http / https） @param {unknown} list */
  function srcLinks(list) {
    const links = (Array.isArray(list) ? list : []).map(sourceOf).filter(Boolean);
    // 同一个网站有好几页：在域名后面编号，不然看起来像重复的同一个链接
    const total = links.reduce((m, u) => m.set(u.host, (m.get(u.host) || 0) + 1), new Map()), seen = new Map();
    const label = (/** @type {{ host: string }} */ u) => { const n = (seen.get(u.host) || 0) + 1; seen.set(u.host, n); return total.get(u.host) > 1 ? `${u.host} ${n}` : u.host; };
    return links.length ? h('p.cd-src', null, h('span', null, t('card.sources')), links.map((u, i) => [i ? ' · ' : null,
      h('a.cd-src-a', { href: u.href, target: '_blank', rel: 'noopener noreferrer' }, h('span', null, label(u)), icon('open', { cls: 'cd-src-ic' }))])) : null;
  }
  /** 这张卡：完整核对成功过写哪天；只核对了一部分 / 没成功的写哪天、哪几项待确认（官方清单对照这种内部项目不列） @param {any} prod */
  function cardCheckLines(prod) {
    const ch = prod.check || null;
    const month = /^\d{4}-\d{2}$/.test(String(prod.asOf || '')) ? fmtMonth(prod.asOf + '-01', lang) : '';
    const tried = ch && ch.result !== 'ok' && isDay(ch.at);
    const when = isDay(prod.verified) ? t('card.verified', { date: day(prod.verified) })
      : tried ? (ch.result === 'partial' ? t('card.notFull') : month ? t('card.asOfTried', { month }) : '') : month ? t('card.asOf', { month }) : '';
    const shown = tried && Array.isArray(ch.open) ? ch.open.filter((/** @type {any} */ o) => o.what !== 'coverage') : [];
    const lastTry = tried ? t(ch.result === 'failed' ? 'card.checkFailed' : 'card.checkPartial', { date: day(ch.at) }) : '';
    const open = shown.length ? t('card.chkOpen', { list: listJoin(shown.map((/** @type {any} */ o) => openText(prod, o, lang)), lang) }) : '';
    return [when ? h('p', null, when) : null, lastTry ? h('p', null, lastTry, open ? h('span.cd-chk-open', null, ' ' + open) : null) : null];
  }
  /** 积分计划、发卡行：它们自己的记录（最近完整成功、之后没核对完 / 没成功、只核对过一部分、没核对过） @param {string} entity */
  function sharedCheckLine(entity) {
    const ch = sharedCheck(entity);
    const open = ch && ch.result !== 'ok' && Array.isArray(ch.open) ? listJoin(ch.open.filter((/** @type {any} */ o) => o.what !== 'coverage').map(sharedOpenText), lang) : '';
    const failed = ch && ch.result === 'failed';
    const key = (/** @type {string} */ withOpen, /** @type {string} */ none) => (open ? withOpen : none);
    return !ch ? t('card.src.chkNever')
      : isDay(ch.ok) && ch.result === 'ok' ? t('card.src.chkOk', { date: day(ch.ok) })
        : isDay(ch.ok) ? t(failed ? key('card.src.chkOkThenFailed', 'card.src.chkOkThenFailedNone') : key('card.src.chkOkThen', 'card.src.chkOkThenNone'), { date: day(ch.ok), at: day(ch.at), open })
          : t(failed ? key('card.src.chkTried', 'card.src.chkTriedNone') : key('card.src.chkPartial', 'card.src.chkPartialNone'), { date: day(ch.at), open });
  }
  function footSec(c, prod) {
    const issKey = prod ? prod.issuer : issuerKeyOf(c), iss = issuer(issKey);
    // 资料库里没有的卡：认得出发卡行、上面写了申卡规则的，详情里只有发卡行那一部分
    if (!prod && !(iss && Array.isArray(iss.rules) && iss.rules.length)) return null;
    const prog = prod ? program(prod.program) : null;
    // 展开着的重画以后还展开着（同步、记一笔、撤销都会重画），点开、收起记在 ui 里
    return h('footer.cd-foot', null, h('details.cd-src-details', { open: ui.srcOpen || null, ontoggle: (/** @type {any} */ e) => { ui.srcOpen = !!e.target.open; } },
      h('summary', { dataset: { fid: 'cd-src-details' } }, h('span', null, t('card.det.h')), h('span.cd-src-sep', { 'aria-hidden': 'true' }, '·'), h('span.cd-src-status', null, srcStatus(prod, issKey))),
      prod ? h('div.cd-det-part', null, h('h3.cd-subh', null, t('card.det.card')), ...cardCheckLines(prod), ...bankLines(c), srcLinks(prod.sources)) : null,
      prog ? h('div.cd-det-part', null, h('h3.cd-subh', null, t('card.det.program', { name: text(prog.name, lang) })), h('p', null, sharedCheckLine('program:' + prod.program)), srcLinks(prog.sources)) : null,
      iss ? h('div.cd-det-part', null, h('h3.cd-subh', null, t('card.det.issuer', { name: iss.short || iss.name })), h('p', null, sharedCheckLine('issuer:' + issKey)), srcLinks(iss.sources)) : null));
  }

  function draw() {
    const c = card();
    const prod = product(c.product);
    // 资料库里没有的卡：攒点、花点那几节换成一句话；可能为空的几节先去掉（replaceChildren 会把 null 写成字）
    // 关掉的卡：下面的权益、攒点、花点是资料库里这张卡现在的样子，持卡的时候可能不一样（不拿今天的权益当成当时的）
    const closedNote = c.status === 'closed' && prod ? h('p.cd-note.cd-closed-note', null, t('card.closedCatalog')) : null;
    content.replaceChildren(...[
      head(c),
      checkSec(c),
      factsSec(c),
      changesSec(c),
      subSec(c),
      benSec(c),
      maybeSec(c),
      closedNote,
      perksSec(prod),
      prod ? earnSec(c, prod) : noCatalogSec(),
      !c.product ? ownEarnSec(c) : null,
      promosSec(prod),
      prod ? redeemSec(prod) : null,
      tipsSec(prod),
      rulesSec(c, prod),
      notesSec(c),
      remSec(c),
      catChangesSec(prod),
      footSec(c, prod),
    ].filter(Boolean));
  }
  /** 重画以后焦点回到 fid 那个控件（没有就算了） */
  function focusFid(fid) {
    const el = fid ? main.querySelector(`[data-fid="${fid}"]`) : null;
    if (el) { el.focus({ preventScroll: true }); return true; }
    return false;
  }
  /** 只改这一页的开关（管理、已隐藏）：就地重画 */
  function redraw(fid) { draw(); focusFid(fid); }
  /** 改数据：先记下重画以后焦点去哪（刚点的按钮会跟着那一行一起没了） */
  function act(fid, fn) {
    pendingFocus = fid;
    fn();
    queueMicrotask(() => { pendingFocus = null; });
  }

  main.append(navbar, content);
  draw();
  return {
    onChange() {
      if (leaving) return;
      if (!card()) { gone(); return; }
      const a = document.activeElement, fid = a && a.dataset && main.contains(a) ? a.dataset.fid : null;
      const want = pendingFocus;
      pendingFocus = null;
      draw();
      if (!focusFid(want)) focusFid(fid);
    },
    cleanup: closeSheet,
  };
}
