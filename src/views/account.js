// 一个账户（#/a/<id>，README「一个账户」）：最上面银行的方块、名字（大字；和官方名称不一样时下面一行另一个）、银行 · 尾号、状态；
// 资料（类型、开户日期和持有多久、关户日期、账户利率（哪天确认的；选了跟随官方利率而且能跟随的写跟随，跟随不了的说为什么）和补充说明、
// 银行那一格只在宣布了 / 生效了换银行时才有；没选公开产品的列出按银行名找到的候选（不自动连）；官方参考 APY（资料库照官网写的：数、官网写的生效日期、条件、分档、促销）、
// 官网公开利率（自己记的，另写一行，不当成这个账户的）、
// 关户提醒（core/accounts.js 的 closeInfo：自设持有期、条款写的持有要求各写一行；有没到的日子写「哪天前先别关」，都满了只说满了、
// 不说「可以关户」；奖励待到账、进度待确认另写一行））；
// 开户奖励：金额、要求、Promo Code（能复制）、达标截止（已达标后不再催）、依据、附带的权益（ui/offer.js）；
// 一个分体按钮：左边紫色的做下一步（先达标再到账），右边连着的 ▾ 弹出四个状态、能直接改回任一步（到账以后同样的样子换成绿色「已到账 ▾」，整块点了弹出选单）；
// 旧记录是否达标不知道的仍待确认；
// 以前的条件原文里还有、「要求」里没有的；笔记里写着的建议）；
// 月费和免月费的条件、策略与笔记（原样，保留换行）、提醒（日期 + 字，做完的划掉；改提醒在编辑页）；
// 最下面「资料来源与核对详情」（收起来的，标题旁一句官网利率的核对状态）：公开产品的官方名称、品牌、银行全名、开户时记的银行、官网利率哪天看到的、出处。
// 银行、尾号、状态最上面写着，资料里不重复；编辑页已经解释过的（资料库怎么存、跟随不会改你记的……）这里不再说。
// 关户提醒、开户奖励的状态都由 core/accounts.js 算，利率由 core/deposits.js 的 rateCompare 算（列表用同一个），这里只管怎么画。
// 顶栏：返回（双栏右栏里 CSS 藏起来：左栏「银行账户」就是上一页）、「编辑」（#/a/<id>/edit）；删除在编辑页最下面（和信用卡一样）。
// 账户不在了（地址错了、别的设备删掉了、同步来的删除）→ 回「银行账户」并提示。
// 没有输入框：数据变了由 app 整页重画（按钮带 data-fid，重画后焦点放回去）。「资料来源与核对详情」展开着的，同一栏重画以后还展开着
// （记在这一栏的容器上：app 重画时还是同一个容器）；新打开这一页（land）收起来。「标记为已到账」按完按钮就没了：用键盘、读屏按的，焦点先挪到
// 状态那一句（也带 data-fid），重画后停在「12月3日到账」上，不掉回页首。开户奖励的样子和一张卡的开卡奖励一样（css/cards.css 的 .cd-bonus）。
import { h, icon, backText, copyText } from '../ui/dom.js';
import { t, listJoin } from '../i18n.js';
import { liveAccount, accountName, accountOfficialName, accountBank, accountBankInfo, closeInfo, bonusInfo, rateText, bonusStage, setBonusStage, clearBonus, BONUS_STAGES } from '../core/accounts.js';
import { depositOf, depositCandidates, rateCompare, referenceApy } from '../core/deposits.js';
import { text, sharedCheck, checkKind } from '../core/catalog.js';
import { reviewFor } from '../core/review.js';
import { hintRow, legacyReqRow } from '../ui/review.js';
import { offerView } from '../ui/offer.js';
import { remindersView } from '../ui/reminders.js';
import { own, reqBody } from '../core/util.js';
import { endingText } from '../core/cards.js';
import { isDay, fmtDate, heldFor } from '../core/days.js';
import { fmtUsd, fmtRate } from '../core/money.js';
import { pill, facts, sec } from '../ui/parts.js';
import { bankTileEl } from '../ui/cardTile.js';

const str = v => (typeof v === 'string' ? v.trim() : '');
/** 状态的颜色：正常持有绿、等待奖励入账琥珀、已关户紫（照 Notion） */
const STATUS_TONE = { open: 'ok', pending: 'warn', closed: 'done' };
/** 删掉以后能撤销的时间（app 的撤销提示条留 10 秒） */
const UNDO_MS = 10000;
/**
 * 「资料来源与核对详情」展开着没有：容器（app 的这一栏，重画时不换）→ { 哪个账户, 开着没有 }。
 * 页面每次重画都是重新调 render（不返回 onChange），记在 render 里面的会丢
 * @type {WeakMap<object, { id: string, open: boolean }>}
 */
const DET_OPEN = new WeakMap();

export function render(main, params, ctx) {
  const id = params.id;
  const lang = ctx.lang(), today = ctx.today();
  const acc = liveAccount(ctx.state, id);
  const navbar = h('header.navbar.lp-nav', null,
    h('button.back', { type: 'button', onclick: () => ctx.back('/accounts') }, icon('back'), backText(ctx, t('nav.accounts'))),
    acc ? h('div.nav-acts', null, h('button.tb-btn', { type: 'button', dataset: { fid: 'acct-edit' },
      onclick: () => ctx.navigate('/a/' + encodeURIComponent(id) + '/edit') }, icon('pencil'), t('common.edit'))) : h('span'));
  main.append(navbar);
  if (!acc) { gone(); return undefined; }

  // 不在了：回「银行账户」、说一声。连着两次重画（同步来的几条修改）都排了「回去」时，第二次看到地址已经不是这个账户了，不再走、不再提示。
  // 刚删掉的（还在 10 秒的撤销时间里：编辑页最下面删完退回到这一页）悄悄回去、不提示：提示条只有一条，会把带「撤销」的那条顶掉
  function gone() {
    const rec = own(own(ctx.state.data, 'accounts'), id);
    const fresh = !!(rec && rec.deleted && Date.now() - Number(rec.deletedAt) < UNDO_MS);
    queueMicrotask(() => {
      const r = ctx.route;
      if (r && !(r.name === 'account' && r.id === id)) return;
      ctx.navigate('/accounts', { replace: true });
      if (!fresh) ctx.toast(t('acct.gone'));
    });
  }

  const name = accountName(acc) || t('acct.untitled');
  /** 今年的日子不写年份（和一张卡的「哪天截止」一样） @param {string} d */
  const soon = d => fmtDate(d, lang, { year: !isDay(d) || d.slice(0, 4) !== today.slice(0, 4) });
  /** 状态的小标签（最上面、资料里各一个：和一张卡一样） */
  const statusPill = () => pill(t('acct.status.' + acc.status), STATUS_TONE[acc.status] || 'muted');
  // 银行：跟随资料库的写产品的品牌，自己定的写自己写的（开户时记的字一直留着，资料那一格另写）
  const bank = accountBank(acc);
  const ending = acc.ending ? endingText(acc.ending) : '';
  const mine = str(acc.name).trim(), official = accountOfficialName(acc);
  const alt = mine && official && mine !== official ? (name === official ? t('acct.altMine', { name: mine }) : t('acct.altOfficial', { name: official })) : '';

  // ---------- 最上面 ----------
  const hero = h('div.acct-hero.push-head', null,
    bankTileEl(bank || acc.bank, { size: 'lg' }),
    h('div.acct-hero-text', null,
      h('h1.acct-name', { tabindex: -1, dataset: { fid: 'lp-title' } }, name),
      alt ? h('p.acct-alt', null, alt) : null,
      bank || ending ? h('p.acct-hero-sub', null, [bank, ending].filter(Boolean).join(' · ')) : null,
      statusPill()));

  // ---------- 资料 ----------
  /**
   * 关户提醒：小标签说总的（哪天前先别关 / 已知的持有期都满了 / 缺开户日期），下面自设、条款各一行（各算各的、各写各的日子），
   * 奖励待到账、进度待确认再一行。满了不用绿色（不是银行说可以关），有没到的日子用琥珀色
   */
  function closeEl() {
    const ci = closeInfo(acc, today);
    if (ci.kind === 'closed') return pill(t('acct.close.closed'), 'done', { cls: 'wrap' });
    const head = ci.kind === 'wait' ? pill(t('acct.close.wait', { date: fmtDate(ci.until, lang) }), 'warn', { cls: 'wrap' })
      // 条款记了、但日子算不出（缺开户日期、没写多久）：只说自设的满了，缺口另写一行
      : ci.kind === 'met' ? pill(t(ci.terms && !ci.gap ? 'acct.close.metAll' : 'acct.close.metOwn'), 'muted', { cls: 'wrap' })
      : pill(t('acct.close.unknown'), 'muted', { cls: 'wrap' });
    const o = ci.own;
    const ownLine = !o.date ? t('acct.close.ownNoDate', { days: o.days })
      : o.left != null && o.left > 0 ? t('acct.close.ownLeft', { days: o.days, date: fmtDate(o.date, lang), n: o.left })
      : o.left === 0 ? t('acct.close.ownToday', { days: o.days }) : t('acct.close.ownMet', { days: o.days, date: fmtDate(o.date, lang) });
    const tm = ci.terms;
    const termsLine = !tm ? '' : !tm.months && !tm.days ? t('acct.close.gapNoLength')
      : !tm.date ? t(tm.days ? 'acct.close.termsNoDateD' : 'acct.close.termsNoDateM', { n: tm.days || tm.months })
      : tm.left != null && tm.left > 0 ? t('acct.close.termsLeft', { date: fmtDate(tm.date, lang), n: tm.left })
      : tm.left === 0 ? t('acct.close.termsToday') : t('acct.close.termsMet', { date: fmtDate(tm.date, lang) });
    return [head,
      h('small.acct-close-own', null, ownLine),
      termsLine ? h('small.acct-close-terms', null, termsLine) : null,
      // 条款的原话是自己记的，原样
      tm && tm.note ? h('small.acct-close-note', null, t('acct.close.termsNote', { note: tm.note })) : null,
      ci.bonus ? h('small.acct-close-bonus', null, t(ci.bonus === 'pending' ? 'acct.close.bonusPending' : 'acct.close.bonusUnknown')) : null];
  }
  // 持有多久：关了的算到关户那天
  const until = acc.status === 'closed' && isDay(acc.closeDate) ? acc.closeDate : today;
  const held = isDay(acc.openDate) ? heldFor(acc.openDate, until) : null;
  const rate = rateText(acc);
  // 利率和列表用同一个算法（core/deposits.js 的 rateCompare）：跟随官网时这里就是官网的数，下面「官方参考 APY」不再写一遍
  const rc = rateCompare(acc), rr = rc.rate;
  // 有 APY 时补充说明另起一行小字（没有 APY 时 rateText 写的就是补充说明，不重复）
  const note = typeof rr.value === 'number' ? str(acc.rateNote) : '';
  const rateAt = rr.follow ? t('acct.rateFollow', { date: fmtDate(rr.at, lang) }) : isDay(acc.apyAt) ? t('acct.rateAt', { date: fmtDate(acc.apyAt, lang) }) : '';
  // 没跟随、自己记的和官网一样：说一句一样，不另写一遍数
  const rateSame = rc.same && rc.official && isDay(rc.official.seen) ? t('acct.rateSame', { date: fmtDate(rc.official.seen, lang) }) : '';
  // 跟随着官网、自己记的又不一样：另写一句自己记的，对照不丢
  const rateMine = rc.mine ? (isDay(rc.mine.at) ? t('acct.rateMine', { rate: fmtRate(rc.mine.value) + ' APY', date: fmtDate(rc.mine.at, lang) }) : t('acct.rateMineNoDate', { rate: fmtRate(rc.mine.value) + ' APY' })) : '';
  // 选了跟随、现在跟随不了（资料库没核对、没确认下来、分档、有条件、促销、定存）：照实说，照旧显示自己记的；自己也没记的说没记，不说「显示的是你记的」
  const followNo = rr.blocked ? t(rate ? 'acct.followNo' : 'acct.followNoNone', { why: t('acct.followWhy.' + rr.blocked) }) : '';
  const dep = depositOf(acc);
  /**
   * 银行那一格：只在宣布了还没生效的换银行、生效了的（历史）时才有——品牌最上面写着；银行的全名、开户时自己记的放在最下面的详情里
   */
  function bankEl() {
    const b = accountBankInfo(acc, today);
    if (!b.pending.length && !b.done.length) return '';
    const eta = (/** @type {any} */ x) => (x.expected ? text(x.expected, lang) : '');
    return [b.brand,
      ...b.pending.map(x => h('small', null, eta(x) ? t('acct.bankPending', { date: fmtDate(x.announced, lang), to: x.to, eta: eta(x) }) : t('acct.bankPendingNoEta', { date: fmtDate(x.announced, lang), to: x.to }))),
      ...b.done.map(x => h('small', null, t('acct.bankDone', { date: fmtDate(x.effective, lang), to: x.to, announced: fmtDate(x.announced, lang) })))];
  }
  /**
   * 对应的公开产品：选了的、官方名称最上面已经写着（大字，或者下面那一行「官方名称：…」）就不在资料里重复（品牌、银行全名在详情里）；
   * 最上面没写（自己没起名字、又没选显示官方名称，大字是「未命名账户」；关了的账户照旧写当时记的名字）的照样写一行；
   * 资料库里找不到了的说一句；没选的列出按银行名找到的候选（只是候选，在编辑里选）
   */
  function productFact() {
    if (dep) return name === official || (!!alt && name !== official) ? null : [t('acct.f.product'), h('span', null, dep.name), { cls: 'acct-product' }];
    if (str(acc.product)) return [t('acct.f.product'), [h('span', null, str(acc.product)), h('small', null, t('acct.productGone'))], { cls: 'acct-product' }];
    const cands = depositCandidates(acc);
    return cands.length ? [t('acct.f.product'), [h('span', null, t('acct.productNone')),
      h('small', null, t('acct.productCands', { list: listJoin(cands.map(d => d.name + ' (' + d.brand + ')'), lang) }))], { cls: 'acct-product' }] : null;
  }
  /** 官网的利率怎么写：分档的写最低到最高（「0.001%–0.005% APY」），不拿代表的那一档当成整个产品的利率 @param {any} a dep.apy */
  function apyText(a) {
    const vs = (Array.isArray(a.tiers) ? a.tiers : []).map((/** @type {any} */ x) => x.value).filter((/** @type {any} */ v) => typeof v === 'number');
    const lo = vs.length ? Math.min(...vs) : a.value, hi = vs.length ? Math.max(...vs) : a.value;
    return (lo !== hi ? fmtRate(lo) + '–' + fmtRate(hi) : fmtRate(a.value)) + ' APY';
  }
  /**
   * 官方参考 APY（资料库照官网写的）：数和哪天在官网看到（跟随着、或者和自己记的一样时上面已经写了，这里不重复）；官网写的生效日期、条件、分档、促销、出处
   * 不管跟不跟随都照写（它们决定这个利率适不适用）；什么都不用写的不画这一格。没核对过照实说
   */
  function refFact() {
    if (!dep) return null;
    const a = referenceApy(acc, dep);
    // 地区：没选、或者选的不在资料里才叫用户去选；选了、资料里这个地区还没有数的照下面写「待确认」
    const region = !!dep.regions?.length && !dep.regions.some(r => r.key === str(acc.rateRegion));
    if (dep.family || region) return [t('acct.f.refApy'), h('span', null, t(dep.family ? 'acct.refFamily' : 'acct.refRegion')), { cls: 'acct-ref' }];
    // 没有数：核对过（有核对记录、写了哪天在官网看到）但没确认下来的写「待确认」，和真的没核对过的分开（页底的核对状态写着是哪一种）
    if (!a || typeof a.value !== 'number') {
      const ch = sharedCheck('deposit:' + dep.id);
      const tried = !!(ch && isDay(ch.at)) || !!(a && isDay(a.seen));
      return [t('acct.f.refApy'), h('span', null, t(tried ? 'acct.refUnclear' : 'acct.refNone')), { cls: 'acct-ref' }];
    }
    // 每一档整段不拆（窄屏上不在「$0–」后面折行）
    const tiers = (Array.isArray(a.tiers) ? a.tiers : []).map(x => {
      const min = fmtUsd(typeof x.min === 'number' ? x.min : 0), rate = fmtRate(x.value);
      return h('span.acct-tier', null, typeof x.max === 'number' ? t('acct.tierRange', { min, max: fmtUsd(x.max), rate }) : t('acct.tierFrom', { min, rate }));
    }).flatMap((el, i) => (i ? [t('acct.tierSep'), el] : [el]));
    // 条件和分档合成一句（「浮动 APY，按余额分档：…」），不另起一行「分档：」重复说
    const cond = a.cond ? text(a.cond, lang).trim() : '';
    const conds = [
      isDay(a.from) ? h('small', null, t('acct.refFrom', { date: fmtDate(a.from, lang) })) : null,
      ...(tiers.length && cond && !/[。.；;！!？?]/.test(cond.replace(/[。.；;：:]+$/, ''))
        ? [h('small', null, cond.replace(/[。.；;：:]+$/, ''), t('acct.listColon'), ...tiers)]
        : [cond ? h('small', null, cond) : null, tiers.length ? h('small', null, t('acct.refTiersH'), t('acct.listColon'), ...tiers) : null]),
      a.promo ? h('small', null, t('acct.refPromo')) : null].filter(Boolean);
    if (!rc.showValue && !conds.length) return null;
    return [t('acct.f.refApy'), [rc.showValue ? h('span.num', null, apyText(a)) : null, ...conds], { cls: 'acct-ref' }];
  }
  // 官网公开的利率另写一行：可能是新开户、促销、某个余额档位的，不当成这个账户的
  const pub = typeof acc.pubApy === 'number' ? fmtRate(acc.pubApy) + ' APY' : '';
  const pubAt = isDay(acc.pubApyAt) ? t('acct.pubRateAt', { date: fmtDate(acc.pubApyAt, lang) }) : '';
  // 银行、尾号、状态最上面写着，这里不重复
  const factsSec = sec(t('acct.secFacts'), facts([
    [t('acct.f.bank'), bankEl()],
    [t('acct.f.kind'), t('acct.kind.' + acc.kind)],
    [t('acct.f.opened'), acc.openDate ? [h('span.num', null, fmtDate(acc.openDate, lang)), held ? h('small', null, t('acct.held', { y: held.years, m: held.months })) : null] : ''],
    [t('acct.f.closed'), acc.closeDate ? h('span.num', null, fmtDate(acc.closeDate, lang)) : ''],
    [t('acct.f.rate'), rate ? [h('span.num', null, rate), rateAt ? h('small', null, rateAt) : null, rateSame ? h('small', null, rateSame) : null, rateMine ? h('small.acct-rate-mine', null, rateMine) : null, note ? h('small', null, note) : null, followNo ? h('small.acct-follow-no', null, followNo) : null]
      : followNo ? h('small.acct-follow-no', null, followNo) : ''],
    productFact(),
    refFact(),
    pub ? [t('acct.f.pubRate'), [h('span.num', null, pub), pubAt ? h('small', null, pubAt) : null], { cls: 'acct-pub' }] : null,
    // 关户提醒：自设持有期、条款的持有要求、奖励到账没有放在一格里（以前分成「安全关户日期」「条款的持有要求」两格，日子过了还会一直说「先别关」）
    [t('acct.f.safe'), closeEl(), { cls: 'acct-safe' }],
  ]), { id: 'acct-facts' });

  // ---------- 开户奖励（有奖励记录——core/accounts.js 的 hasBonus——、写了依据或附带的权益、自己选过「无开户奖励」才有）：和一张卡的开卡奖励同一个样子——金额（大字）、要求、期限、依据、附带的权益、一句状态、按钮 ----------
  /**
   * 达标截止是怎么来的：按开户日期 + 90 天 / 3 个月估的（照条款的单位说，以银行为准）；起算日不清楚要自己填。写明的截止不用另说（状态那一句写着日子）
   * @param {ReturnType<typeof bonusInfo>} b
   */
  function winText(b) {
    if (b.byKind === 'est') return b.days != null ? t('acct.byEstDays', { n: b.days }) : t('acct.byEstMonths', { n: b.months });
    // 算不出：缺开户日期（补上就能估）和起算日不是开户日（要自己填截止日）分开说
    return b.byKind === 'ask' ? t(b.need === 'openDate' ? 'acct.byNeedOpen' : 'acct.byAsk') : '';
  }
  function bonusSec() {
    const b = bonusInfo(acc, today);
    const extra = offerView(acc.bonus, { openDate: str(acc.openDate), today, lang, hold: false });
    // 自己选了「无开户奖励」的留着这一节、照实写没有：一眼看得出是确认过的，不是漏填；▾ 照样能改回在追踪的那几步
    const marked = acc.bonus.none === true;
    // 等待奖励入账、没写金额的也画：不然概览、列表说「等奖励」，这里却没有「标记为已到账」
    if (b.state === 'none' && !marked && b.amount == null && !b.req && !str(acc.bonus.promo) && !extra.length) return null;
    // 只写了依据、附带的权益（没有奖励记录）：照样列出来，但不写状态、不给进度按钮——关户提醒、复核也都不说，没有要确认的，不猜成在等入账
    const none = b.state === 'none';
    const done = b.state === 'done', qualified = b.state === 'qualified';
    const stage = marked ? 'none' : bonusStage(acc);
    // 没确认达标才看截止；确认以后只等实际到账，旧的预计到账日期不参与。
    const late = !done && !qualified && b.daysLeft != null && b.daysLeft < 0;
    // 到账了写日期；已达标写待到账；还没标达标时才数截止日。
    const text = done ? (b.check ? t('acct.bonus.doneGuess') : b.got ? t('acct.bonus.done', { date: fmtDate(b.got, lang) }) : t('acct.bonus.doneNoDate'))
      : qualified ? t('acct.stage.qualified')
      : b.state === 'unknown' ? t('acct.stage.unknown')
      // 没有截止：明确选了未达标的说未达标（缺什么在上面那一句），别的是等入账
      : !b.by ? t(stage === 'unmet' ? 'acct.stage.unmet' : 'acct.bonus.pending')
      : b.daysLeft === 0 ? t('acct.dueToday')
      : b.daysLeft != null && b.daysLeft < 0 ? t('acct.bonusLate', { date: soon(b.by), n: -b.daysLeft })
      : t('acct.bonus.by', { date: soon(b.by), n: b.daysLeft });
    const win = !done && !qualified && !none ? winText(b) : '';
    // ▾ 里是看不见的原生下拉框（盖住那一块）：点了弹出系统的选单，读屏念「修改状态」和现在是哪一步，键盘照样能选
    const progress = h('select.split-menu', { 'aria-label': t('acct.changeProgress'), title: t('acct.changeProgress'), dataset: { fid: 'acct-bonus-progress' },
      onchange: () => changeStage(progress.value) }, [...BONUS_STAGES, 'none'].map(v => h('option', { value: v, selected: v === stage }, t('acct.stage.' + v))));
    const items = reviewFor(ctx.state, today, id);
    const hints = items.filter(r => r.kind === 'hint' && r.hint);
    const legacy = items.filter(r => r.kind === 'req');
    // 状态可以直接更正，不必为了改回上一步进入完整编辑页。
    const ask = b.state === 'unknown' || b.check;
    const cls = done && !b.check ? 'done' : late || ask ? 'late' : 'wait';
    return sec(t('acct.secBonus'), h('div.card.acct-bonus', null, ...[
      b.amount != null ? h('p.acct-bonus-amt.num', null, fmtUsd(b.amount)) : null,
      // 「要求」是页面加的小标题，单独一行；下面是自己写的字（原样、保留换行），不和它拼成一句
      reqBody(b.req) ? h('div.req-block', null, h('p.req-h', null, t('acct.bonus.reqH')), h('p.acct-bonus-req.req-text', null, reqBody(b.req))) : null,
      win ? h('p.acct-bonus-req.acct-win' + (b.byKind === 'ask' ? '.warn' : ''), null, win) : null,
      str(acc.bonus.promo) ? h('div.acct-promo', null, h('span', null, t('acct.promo') + ': '), h('code', null, acc.bonus.promo),
        h('button.btn.small', { type: 'button', dataset: { fid: 'acct-promo-copy' }, onclick: async () => ctx.toast(t(await copyText(acc.bonus.promo) ? 'acct.promoCopied' : 'sync.copyFail')) }, t('acct.copyPromo'))) : null,
      ...extra,
      // 状态那一句带 tabindex：标记到账以后按钮没了，焦点先挪到这里，重画后 app 按 data-fid 放回同一句，读屏接着念「哪天到账」
      marked ? h('p.acct-bonus-state.none', { tabindex: -1, dataset: { fid: 'acct-bonus-state' } }, icon('minus'), h('span', null, t('acct.stage.none')))
      : none ? null : h('p.acct-bonus-state.' + cls, { tabindex: -1, dataset: { fid: 'acct-bonus-state' } },
        icon(cls === 'done' ? 'check' : cls === 'late' ? 'alert' : 'clock'), h('span', null, text)),
      // 没有下一步：和已到账一样整块是下拉框，左边写「修改状态」（状态已经写在上面那一句）
      marked ? h('div.acct-bonus-acts', null, h('div.split.whole', null,
        h('span.btn.small.split-main', { 'aria-hidden': 'true' }, t('acct.changeProgress')),
        h('span.btn.small.split-more', null, icon('chevDown', { cls: 'split-chev' })), progress)) : null,
      // 左边一点就是下一步（按钮上的字跟着现在的状态变）。到账以后没有下一步：样子不变（左边字、右边 ▾），换成绿色写「已到账」，
      // 下拉框盖住整块（点哪里都弹出选单，改回上一步）；读屏念下拉框的「修改状态」和选中的「已到账」，左边的字不重复念
      none ? null : h('div.acct-bonus-acts', null, done
        ? h('div.split.whole', null,
          h('span.btn.small.ok-fill.split-main', { 'aria-hidden': 'true' }, t('acct.stage.received')),
          h('span.btn.small.ok-fill.split-more', null, icon('chevDown', { cls: 'split-chev' })), progress)
        : h('div.split', null,
          h('button.btn.small.primary.split-main', { type: 'button', dataset: { fid: 'acct-bonus-done' },
            onclick: () => changeStage(qualified ? 'received' : 'qualified') }, t(qualified ? 'acct.markBonus' : 'acct.markQualified')),
          h('span.btn.small.primary.split-more', null, icon('chevDown', { cls: 'split-chev' }), progress))),
      legacy.length ? h('ul.rv-hints', null, legacy.map(r => legacyReqRow(ctx, r, { current: b.req, onDone: focusState }))) : null,
      hints.length ? h('ul.rv-hints', { 'aria-label': t('rev.hintsH') }, hints.map(r => hintRow(ctx, r, { lang, today: ctx.today, onDone: focusState }))) : null,
    ].filter(Boolean)), { id: 'acct-bonus' });
  }
  /** 按钮马上就没了：用键盘、读屏按的（焦点在这一页里），焦点先挪到状态那一句。鼠标点的（Safari 点按钮不给焦点）不用管 */
  function focusState() {
    const st = main.querySelector('[data-fid="acct-bonus-state"]');
    if (st && main.contains(document.activeElement)) st.focus({ preventScroll: true });
  }
  function changeStage(stage) {
    if (stage === 'none') { if (acc.bonus.none !== true) noBonus(); return; }
    focusState();
    ctx.mutate(s2 => setBonusStage(s2, id, stage, ctx.today(), Date.now()), { undoLabel: t('acct.progressChanged', { name }) });
  }
  /** 选单里的「无开户奖励」：先问（会清掉自己写的奖励），10 秒内能撤销；不清的话选单放回原来那一步 */
  async function noBonus() {
    const sel = main.querySelector('[data-fid="acct-bonus-progress"]');
    const status = acc.status === 'pending' ? t('acct.noBonusStatus', { from: t('acct.status.pending'), to: t('acct.status.open') }) : '';
    const ok = await ctx.confirm({ title: t('acct.noBonusQ'), message: [t('acct.noBonusMsg'), status].filter(Boolean).join(' '), confirmLabel: t('acct.noBonusOk'), danger: true });
    if (!ok) { if (sel) sel.value = bonusStage(acc); return; }
    // 这一节留着、按钮换了：焦点先给状态那一句，重画后读屏接着念「无开户奖励」
    focusState();
    ctx.mutate(s2 => clearBonus(s2, id, Date.now()), { undoLabel: t('acct.noBonusDone') });
  }

  // ---------- 提醒：和卡片页同一个样子（ui/reminders.js 的 remindersView） ----------
  function remindersSec() {
    const view = remindersView(acc.reminders, { lang, today, label: t('acct.secReminders') });
    return view ? sec(t('acct.secReminders'), view, { id: 'acct-reminders' }) : null;
  }

  // ---------- 最下面：资料来源与核对详情（收起来的；标题旁一句官网利率的核对状态） ----------
  const mem = DET_OPEN.get(main);
  const detOpen = !!(mem && mem.id === id && mem.open);
  /** 连着公开产品、或者有银行全名可写时才有 */
  function detailsSec() {
    const b = accountBankInfo(acc, today);
    const lines = [];
    if (dep) {
      lines.push(h('p', null, t('acct.det.product', { name: dep.name, brand: dep.brand })));
      if (dep.note) lines.push(h('p', null, text(dep.note, lang)));
    }
    // 银行的全名按日子算（宣布了、生效了的换银行照 accountBankInfo）：关了的写关户时的，和上面资料里那一格对得上
    const fullBank = b.bank || (dep ? dep.bank : '');
    if (fullBank) lines.push(h('p', null, t(acc.status === 'closed' ? 'acct.bankAtClose' : 'acct.bankNow', { bank: fullBank })));
    const a = referenceApy(acc, dep);
    if (a && typeof a.value === 'number' && isDay(a.seen)) lines.push(h('p', null, t('acct.det.seen', { rate: apyText(a), date: fmtDate(a.seen, lang) })));
    let host = '', href = '';
    try { const u = new URL(String(a && a.src)); if (u.protocol === 'https:') { host = u.hostname.replace(/^www\./, ''); href = u.href; } } catch (e) { host = ''; }
    if (host) lines.push(h('p', null, t('acct.refSrc'), h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, host)));
    if (!lines.length) return null;
    // 官网利率的核对状态：这个产品自己的记录（资料库的 deposit:<id>），和卡、积分计划的不混；说法和卡片页一样（成功过、最近一次没成功的也分开说）
    const ch = dep ? sharedCheck('deposit:' + dep.id) : null;
    const kind = dep ? checkKind(ch ? ch.ok : '', ch) : '';
    return h('footer.acct-foot', null, h('details.acct-src-details', { open: detOpen || null, ontoggle: (/** @type {any} */ e) => { DET_OPEN.set(main, { id, open: !!e.target.open }); } },
      h('summary', { dataset: { fid: 'acct-src-details' } }, h('span', null, t('card.det.h')),
        kind ? [h('span.cd-src-sep', { 'aria-hidden': 'true' }, '·'), h('span.cd-src-status', null, t('card.src.s.' + kind))] : null),
      h('div.acct-det', null, lines)));
  }

  const prose = (key, text, secId) => (str(text) ? sec(t(key), h('div.card.acct-prose', null, str(text)), { id: secId }) : null);
  // 没有的几节是 null：先 filter 掉（只有 h() 会跳过 null）
  main.append(h('div.page.acct-page', null, ...[
    hero, factsSec, bonusSec(),
    prose('acct.secFee', acc.fee, 'acct-fee'),
    prose('acct.secNotes', acc.notes, 'acct-notes'),
    remindersSec(),
    detailsSec(),
  ].filter(Boolean)));
  // 不返回 onChange：数据变了照样由 app 整页重画。新打开这一页（点进来，不是重画、不是后退回来）时详情收起
  return {
    land() {
      DET_OPEN.delete(main);
      const d = main.querySelector('.acct-src-details');
      if (d) d.open = false;
    },
  };
}
