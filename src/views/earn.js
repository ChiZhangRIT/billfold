// 用哪张卡（#/earn、#/earn?c=<类别>；README「用哪张卡」）：推入的页面（ui/dom.js 的 pushFrame，返回回概览）。
// 上面是所有的消费类别（src/data/categories.js 的顺序，一排排的小按钮，aria-pressed 是选中的那个）；下面是在用的卡在这一类按「每美元大概值多少」排
// （core/earn.js 的 bestCards：倍数 × 每点值几美分 × 加成）：名次、卡面、卡的短名、几倍 / 百分之几和哪种积分、条件和上限，第一名突出一点；
// 下面几句排名以外的：上限（多少、多久一期、和别的类别合计的写出来）和这一期还剩多少（自己记的）、满足条件 / 激活以后才有的更高倍数、在指定渠道订才有的、这一期用不上的。
// 最下面说一句只按类别比（商家算哪一类发卡行说了算，指定商家的专属倍数、限时活动没算进来，排第一不保证最划算），和每点值多少从哪来（设置 → 积分估值，能改）。
// 打开时先看地址里的 ?c=，再看上次看的（billfold.local 的 earnCat），都没有看餐饮；换类别存进 earnCat，地址栏跟着换（ctx.replaceHash：不重画、不加历史记录）。
// 自己管更新（返回 onChange）：数据变了（改了估值、加了卡、别的设备同步来的）只重画结果，类别按钮不动，焦点不丢。
import { h, pushFrame, linkTo } from '../ui/dom.js';
import { t } from '../i18n.js';
import { cardFaceEl } from '../ui/cardTile.js';
import { bestCards, unrankedCount, capShared, storeCardCount } from '../core/earn.js';
import { openCards, cardShort } from '../core/cards.js';
import { CATEGORIES, product, program, text } from '../core/catalog.js';
import { fmtTimes, fmtCents, fmtUsd } from '../core/money.js';

const KEYS = new Set(CATEGORIES.map(c => c.key));
/** 美国的 Costco 店里、加油站只收 Visa 信用卡（和 core/earn.js 的 VISA_ONLY 一样）：这两类下面说一句为什么只列 Visa 卡 */
const VISA_ONLY = new Set(['costco', 'costcoGas']);
const DEFAULT_CAT = 'dining';

/** 地址里的、上次看的、餐饮，第一个认得的 @param {any} params @param {any} ctx */
const startCat = (params, ctx) => [params.query && params.query.c, ctx.local.earnCat].find(k => KEYS.has(k)) || DEFAULT_CAT;

export function render(main, params, ctx) {
  const lang = ctx.lang();
  let cat = startCat(params, ctx);
  // 从概览的常用类别点进来（?c=gas）也算「上次看的」：下次直接打开这一页时还是它
  if (cat !== ctx.local.earnCat) ctx.setLocal({ earnCat: cat });

  const page = pushFrame(main, ctx, t('nav.earn'), { back: '/', backLabel: t('nav.overview'), cls: 'earn' });
  const chips = CATEGORIES.map(c => h('button.chip', { type: 'button', 'aria-pressed': String(c.key === cat), dataset: { fid: 'earn-cat-' + c.key, cat: c.key },
    onclick: () => choose(c.key) }, t('cat.' + c.key)));
  const results = h('section.sec.earn-results', { 'aria-labelledby': 'earn-results-h' });
  // 读屏：按了一个类别，念出哪张排第一（结果在按钮下面，不念的话按了像没反应）
  const status = h('p.sr-only', { role: 'status' });
  page.append(
    h('div.chips.earn-cats', { role: 'group', 'aria-label': t('earn.cats') }, chips),
    status,
    results,
    // 只按消费类别比：指定商家的专属倍数还没算进来，排第一的不一定最划算（这里不写具体商家的倍数，等官方资料确认了再做商家的比较）
    h('p.group-foot.earn-scope', null, t('earn.scope')),
    h('p.group-foot.earn-foot', null, t('earn.foot'), ' ', h('a', { href: '#/settings/values', onclick: linkTo(ctx, '/settings/values') }, t('val.title'))));

  /** @param {string} key */
  function choose(key) {
    cat = key;
    for (const b of chips) b.setAttribute('aria-pressed', String(b.dataset.cat === key));
    ctx.setLocal({ earnCat: key });
    ctx.replaceHash('/earn?c=' + key);
    const rows = paint();
    const name = t('cat.' + key);
    status.textContent = rows.length
      ? t('earn.status', { cat: name, name: cardShort(rows[0].card) || t('card.untitled'), c: fmtCents(rows[0].cents) })
      : t('earn.statusNone', { cat: name });
  }

  /** 几倍 / 百分之几 @param {any} r @param {number} rate */
  const rateText = (r, rate) => fmtTimes(rate, r.unit === 'pct' ? 'cash' : 'pt');
  /**
   * 排名以外要说的几句：上限（多少、多久一期；几类、几条规则合用一个上限的说合计；超过以后几倍，算得出才写）和这一期还剩多少（自己记的）/ 没记 / 起止待确认（都按没超过算）；
   * 比它高、但要满足条件 / 激活以后才有的；要在指定渠道订才有的；这一期用不上的（上限用完了、没激活）
   * @param {any} r @returns {string[]}
   */
  function extraLines(r) {
    const out = [];
    if (r.cap) {
      const line = t(capShared(r.rule) ? 'earn.capLineShared' : 'earn.capLine', { usd: fmtUsd(r.cap.usd, { cents: false }), per: t('earn.per.' + r.cap.per) });
      // 超过以后几倍：core 从结构化的规则算出来的（和上限用完了时排名用的是同一条）；算不出就不写数
      const cap = r.after ? t('earn.capAfter', { cap: line, rate: rateText(r, r.after.rate) }) : line;
      out.push(r.cap.pending ? t('earn.capPendingRow', { cap })
        : r.cap.left != null ? t('earn.capLeft', { cap, left: fmtUsd(r.cap.left) }) : t('earn.capNoLog', { cap }));
    }
    for (const s of r.skipped) out.push(t(s.why === 'capFull' ? 'earn.skipCap' : 'earn.skipActive', { rate: rateText(r, s.rate) }));
    for (const m of r.maybe) {
      const note = text(m.rule.note, lang);
      out.push(m.why === 'activate' ? t('earn.maybeActivate', { rate: rateText(r, m.rate) }) : note ? t('earn.maybeCond', { rate: rateText(r, m.rate), note }) : t('earn.maybeCondBare', { rate: rateText(r, m.rate) }));
    }
    for (const c of r.channels) {
      const note = text(c.rule.note, lang);
      out.push(note ? t('earn.channel', { rate: rateText(r, c.rate), note }) : t('earn.channelBare', { rate: rateText(r, c.rate) }));
    }
    return out;
  }
  /**
   * 一行：名次（一样划算的名次一样）、卡面、短名、几倍和哪种积分、条件和上限；右边每美元约几美分；下面是排名以外要说的几句。
   * 规则自己的说明照写（「要用 Apple Pay」这种会改变能不能拿到）；有结构化上限的，上限在下面那一行写（多少、哪种期、合计、超过以后几倍），
   * 资料库那句上限的原话（首年怎么算这种）不在排名里重复，卡片页「怎么攒点」里照样有
   * @param {any} r @param {number} rank
   */
  function row(r, rank) {
    const prog = program(r.program);
    const notes = [text(r.rule.note, lang), r.cap ? '' : text(r.rule.cap, lang), r.rule.portal ? t('earn.portal') : '', r.card.boost > 0 ? t('earn.boost', { n: r.card.boost }) : '']
      .filter(Boolean).join(' · ');
    const more = extraLines(r);
    return h('li.group-row.earn-row' + (rank === 1 ? '.top' : ''), null,
      h('span.earn-rank.num', null, String(rank)),
      cardFaceEl(r.card, { size: 'mini' }),
      h('span.rec-main', null,
        h('span.rec-title', null, cardShort(r.card) || t('card.untitled')),
        h('span.earn-rate', null, h('b.num', null, fmtTimes(r.rate, r.unit === 'pct' ? 'cash' : 'pt')), prog ? ' ' + text(prog.name, lang) : ''),
        notes ? h('span.earn-note', null, notes) : null,
        more.map(x => h('span.earn-note.earn-more', null, x))),
      // 返现就是那么多钱（3% 是每美元 3¢）；点数按估值算，写「约」
      h('span.earn-val', null, h('span.earn-cents.num', null, r.unit === 'pct' ? fmtCents(r.cents) : t('earn.about', { c: fmtCents(r.cents) })),
        h('span.earn-per', null, t('earn.perDollar'))));
  }

  /** 重画结果，返回排好的几行 */
  function paint() {
    const rows = bestCards(ctx.state, cat, ctx.today());
    const open = openCards(ctx.state);
    // 名次按「比它划算的有几张」算：一样划算的并列（1、1、3）
    const rank = (/** @type {any} */ r) => 1 + rows.filter(x => x.cents > r.cents).length;
    // 没有攒点资料的卡（资料库里没有、自己也没写）不列（core/earn.js）：说一声，免得以为漏了
    const unlisted = unrankedCount(ctx.state);
    const visa = VISA_ONLY.has(cat);
    const empty = !open.length ? t('earn.noCards') : visa && open.some(c => product(c.product)) ? t('earn.noVisa') : t('earn.noRules');
    // 商店卡只在自己那一家用：不在类别里比，说一声
    const stores = storeCardCount(ctx.state);
    const notes = [rows.length && visa ? t('earn.visaOnly') : '', rows.length && unlisted ? t('earn.unlisted', { n: unlisted }) : '', stores ? t('earn.storeCards', { n: stores }) : ''].filter(Boolean);
    results.replaceChildren(
      h('h2.group-h#earn-results-h', null, t('cat.' + cat)),
      rows.length ? h('ul.group.earn-list', null, rows.map(r => row(r, rank(r)))) : h('p.card.earn-empty', null, empty),
      ...notes.map(x => h('p.group-foot', null, x)));
    return rows;
  }

  paint();
  return { onChange() { paint(); } };
}
