// 用哪张卡（#/earn、#/earn?c=<类别>、#/earn?m=<商家>&ch=<买法>；README「用哪张卡」）：推入的页面（ui/dom.js 的 pushFrame，返回回概览）。
// 最上面一个搜索框：搜商家（src/data/merchants.js 里的几家，中英文别名都认；没收录的不编，直接选类别）或类别（core/merchants.js 的 search），点一项就看它。
// 资料库里没有的商家可以自己记一家（名字 + 按哪一类比较，state.data.merchants）：搜不到时「记下…」，记过的在类别下面一排，点了照那一类排，写明是自己记的。
// 下面是类别：常用的几类（src/data/categories.js 的 QUICK_CATS）一排小按钮，其余收在「全部类别」里（选中的在里面就展开）；aria-pressed 是选中的那个。
// 看类别：在用的卡在这一类按「每美元大概值多少」排（core/earn.js 的 bestCards：倍数 × 每点值几美分 × 加成）：名次、卡面、卡的短名、几倍 / 百分之几和哪种积分、
// 条件和上限，第一名突出一点；下面几句排名以外的：上限（多少、多久一期、和别的类别合计的写出来）和这一期还剩多少（自己记的）、满足条件 / 激活以后才有的更高倍数、
// 在指定渠道订才有的、这一期用不上的。最下面说一句只按类别比，和每点值多少从哪来（设置 → 积分估值，能改）。
// 看商家（core/merchants.js 的 merchantCards）：几种买法（门店 / 网站 / 加油站……）一排按钮；会影响结果的条件（Prime 会员、付款方式）才问，不确定的按保守的算；
// 每一行写是商家专属的规则还是按哪个类别算的；刷不了的（卡组织不收）、不知道卡组织的、别家的商店卡不排，下面说几张；这种买法这里不比较的（第三方平台、
// 别的商家卖 Apple 的产品）说为什么。条件记在这台设备上（billfold.local 的 earnCond）。页面上只写会影响怎么用的限制、资格、类别不确定和比较范围；
// 核对过程（哪一页没打开、哪天查的、出处、这一家自己的核对记录）收在最下面默认收起的「资料来源与核对详情」里（和卡片页一样，ui/sources.js）。
// 打开时先看地址里的 ?m= / ?c=，再看上次看的类别（earnCat），都没有看餐饮；换了地址栏跟着换（ctx.replaceHash：不重画、不加历史记录）。
// 自己管更新（返回 onChange）：数据变了（改了估值、加了卡、别的设备同步来的）只重画结果，搜索框、类别按钮不动，焦点不丢。
import { h, pushFrame, linkTo } from '../ui/dom.js';
import { t, listJoin, STRINGS } from '../i18n.js';
import { cardFaceEl } from '../ui/cardTile.js';
import { bestCards, unrankedCount, capShared, storeCardCount, unitForCard } from '../core/earn.js';
import { merchantCards, merchantOf, search, allMerchants, myMerchants, myMerchantOf, validateMyMerchant, saveMyMerchant, removeMyMerchant } from '../core/merchants.js';
import { field, showErr, onEnter, discardGuard } from '../ui/form.js';
import { openCards, cardShort } from '../core/cards.js';
import { CATEGORIES, product, program, text, catChain, sharedKind } from '../core/catalog.js';
import { QUICK_CATS } from '../data/catalog.js';
import { fmtTimes, fmtCents, fmtUsd } from '../core/money.js';
import { fmtDate, isDay } from '../core/days.js';
import { srcLinks, sharedCheckLine } from '../ui/sources.js';

const KEYS = new Set(CATEGORIES.map(c => c.key));
/** 美国的 Costco 店里、加油站只收 Visa 信用卡（和 core/earn.js 的 VISA_ONLY 一样）：这两类下面说一句为什么只列 Visa 卡 */
const VISA_ONLY = new Set(['costco', 'costcoGas']);
const DEFAULT_CAT = 'dining';
const NETWORK = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover' };
/** 搜类别时认的名字：三种语言的类别名（简体、繁体、英文都能搜到） */
const CAT_NAMES = Object.fromEntries(CATEGORIES.map(c => [c.key, Object.values(STRINGS).map(s => s['cat.' + c.key]).filter(x => typeof x === 'string')]));

/** 打开时看什么：地址里的商家（?m=，认得的）→ 地址里的类别 → 上次看的类别 → 餐饮 @param {any} params @param {any} ctx */
function startMode(params, ctx) {
  const q = params.query || {};
  if (q.m && merchantOf(q.m)) return { kind: 'merchant', key: String(q.m), channel: String(q.ch || '') };
  if (q.my && myMerchantOf(ctx.state, q.my)) return { kind: 'mine', key: String(q.my), channel: '' };
  return { kind: 'cat', cat: [q.c, ctx.local.earnCat].find(k => KEYS.has(k)) || DEFAULT_CAT, key: '', channel: '' };
}

export function render(main, params, ctx) {
  const lang = ctx.lang();
  /** @type {{ kind: 'cat' | 'merchant' | 'mine', cat?: string, key: string, channel: string }} */
  let mode = startMode(params, ctx);
  // 「资料来源与核对详情」点开了没有：换买法、改条件、同步来的重画以后照旧；新打开这一页、换了一家商家是收着的
  let srcOpen = false;
  let cat = mode.cat || ctx.local.earnCat || DEFAULT_CAT;
  // 从概览的常用类别点进来（?c=gas）也算「上次看的」：下次直接打开这一页时还是它
  if (mode.kind === 'cat' && cat !== ctx.local.earnCat) ctx.setLocal({ earnCat: cat });

  const page = pushFrame(main, ctx, t('nav.earn'), { back: '/', backLabel: t('nav.overview'), cls: 'earn' });
  // ---------- 搜索 ----------
  const sugg = h('ul.group.earn-sugg', { id: 'earn-sugg', role: 'listbox', 'aria-label': t('earn.searchLabel'), hidden: true });
  const input = h('input.f-in.earn-search', { type: 'search', placeholder: t('earn.searchPh'), 'aria-label': t('earn.searchLabel'), autocomplete: 'off', enterkeyhint: 'search',
    role: 'combobox', 'aria-controls': 'earn-sugg', 'aria-expanded': 'false', dataset: { fid: 'earn-search' },
    oninput: () => suggest(),
    // 输入法选字的回车不算（onEnter 排除）：不然注音、日文选字时一按回车就弹出「记一家商家」
    onkeydown: onEnter(() => { const first = sugg.children[0]; if (first && first.onpick) first.onpick(); }) });
  // 搜不到时的那句话放在列表外面（读屏念出来）；列表里只有选项
  const suggEmpty = h('p.earn-sugg-empty', { role: 'status', hidden: true });
  /** 打了字：列出认得的商家和类别（商家在前）；什么都没有就说现在能查哪几家 */
  function suggest() {
    const q = String(input.value || '').trim();
    const found = search(q, CAT_NAMES, myMerchants(ctx.state));
    // 搜的字就是某一种买法（「Apple Music」）：建议里写上是哪一种，点了直接看它
    const chName = (/** @type {any} */ x) => { const c = x.channel ? x.merchant.channels.find((/** @type {any} */ y) => y.key === x.channel) : null; return c ? `${x.merchant.name} · ${text(c.label, lang)}` : x.merchant.name; };
    const items = found.items.map(x => (x.kind === 'merchant' ? sItem('merchant', chName(x), t('earn.sugg.merchant'), () => openMerchant(x.merchant.key, x.channel || ''), 'earn-m-' + x.merchant.key)
      : x.kind === 'mine' ? sItem('mine', x.mine.name, t('earn.sugg.mine'), () => openMine(x.mine.id), 'earn-sm-' + x.mine.id)
      : sItem('cat', t('cat.' + x.cat), t('earn.sugg.cat'), () => chooseCat(x.cat), 'earn-s-' + x.cat))).slice(0, 8);
    // 没有整个对上的：最后一项「记下…」（只是包含在别的名字里的，比如 AT&T 和 Hyatt，也能记）
    const all = q && !found.exact ? [...items, addItem(q)] : items;
    sugg.replaceChildren(...all);
    suggEmpty.textContent = q && !items.length ? t('earn.noMatch', { q, list: merchantList() }) : '';
    suggEmpty.hidden = !suggEmpty.textContent;
    sugg.hidden = !all.length;
    input.setAttribute('aria-expanded', String(!!all.length));
  }
  /** 一项建议：名字、右边小字是商家还是类别 */
  function sItem(kind, name, tag, pick, fid) {
    const li = h('li.group-row.earn-sugg-item', { role: 'option', tabindex: 0, dataset: { fid, kind },
      onclick: () => pick(), onkeydown: (/** @type {any} */ e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } } },
    h('span.rec-title', null, name), tag ? h('span.earn-sugg-tag', null, tag) : null);
    li.onpick = pick;
    return li;
  }
  /** 「记下…」：自己记一家（搜不到时它是第一项，回车也是它） @param {string} q */
  const addItem = q => sItem('add', t('earn.my.add', { q }), '', () => mySheet({ name: q }), 'earn-my-add');
  const clearSearch = () => { input.value = ''; sugg.replaceChildren(); sugg.hidden = true; suggEmpty.textContent = ''; suggEmpty.hidden = true; input.setAttribute('aria-expanded', 'false'); };

  // ---------- 类别：常用的一排，其余收起来 ----------
  const quick = new Set(QUICK_CATS);
  const chip = (/** @type {string} */ key) => h('button.chip', { type: 'button', 'aria-pressed': 'false', dataset: { fid: 'earn-cat-' + key, cat: key }, onclick: () => chooseCat(key) }, t('cat.' + key));
  const quickChips = QUICK_CATS.filter(k => KEYS.has(k)).map(chip);
  const restChips = CATEGORIES.filter(c => !quick.has(c.key)).map(c => chip(c.key));
  const chips = [...quickChips, ...restChips];
  const more = h('details.earn-more-cats', { open: mode.kind === 'cat' && !quick.has(cat) ? true : null },
    h('summary.earn-more-s', { dataset: { fid: 'earn-more-cats' } }, t('earn.allCats', { n: restChips.length })),
    h('div.chips.earn-cats', { role: 'group', 'aria-label': t('earn.cats') }, restChips));
  const results = h('section.sec.earn-results', { 'aria-labelledby': 'earn-results-h' });
  // 读屏：按了一个类别、商家，念出哪张排第一（结果在按钮下面，不念的话按了像没反应）
  const status = h('p.sr-only', { role: 'status' });
  const scope = h('p.group-foot.earn-scope');
  // 查商家时最下面的「资料来源与核对详情」（看类别时空着）：放在比较范围、估值那两句后面，和卡片页一样在整页最下面
  const srcSlot = h('div.earn-src-slot');
  // 自己记的商家：类别下面一排（没有就不画）
  const mySlot = h('div.earn-my-slot');
  page.append(
    h('div.earn-searchbox', null, input, sugg, suggEmpty),
    h('div.chips.earn-cats.earn-quick', { role: 'group', 'aria-label': t('earn.quickCats') }, quickChips),
    more,
    mySlot,
    status,
    results,
    scope,
    h('p.group-foot.earn-foot', null, t('earn.foot'), ' ', h('a', { href: '#/settings/values', onclick: linkTo(ctx, '/settings/values') }, t('val.title'))),
    srcSlot);

  const paintChips = () => { for (const b of chips) b.setAttribute('aria-pressed', String(mode.kind === 'cat' && b.dataset.cat === cat)); };
  /** @param {string} key */
  function chooseCat(key) {
    mode = { kind: 'cat', cat: key, key: '', channel: '' };
    cat = key;
    clearSearch();
    if (!quick.has(key)) more.open = true;
    ctx.setLocal({ earnCat: key });
    ctx.replaceHash('/earn?c=' + key);
    announce(paint());
  }
  /** @param {string} key @param {string} channel */
  function openMerchant(key, channel) {
    if (key !== mode.key) srcOpen = false;
    mode = { kind: 'merchant', key, channel };
    clearSearch();
    announce(paint());
  }
  /** @param {string} id */
  function openMine(id) {
    mode = { kind: 'mine', key: id, channel: '' };
    srcOpen = false;
    clearSearch();
    announce(paint());
  }
  /** @param {any} rows */
  function announce(rows) {
    const name = mode.kind === 'cat' ? t('cat.' + cat) : mode.kind === 'mine' ? (myMerchantOf(ctx.state, mode.key) || { name: '' }).name : (merchantOf(mode.key) || { name: '' }).name;
    status.textContent = rows.length
      ? t('earn.status', { cat: name, name: cardShort(rows[0].card) || t('card.untitled'), c: fmtCents(rows[0].cents) })
      : t('earn.statusNone', { cat: name });
  }

  /** 现在能查的商家（从资料来：加了商家这里跟着变） */
  const merchantList = () => listJoin(allMerchants().map(x => x.name), lang);
  /** 看着的这一家的某种买法给人看的名字 @param {string} k */
  const chLabel = k => { const c = (merchantOf(mode.key) || { channels: [] }).channels.find((/** @type {any} */ x) => x.key === k); return c ? text(c.label, lang) : k; };
  /** 几倍 / 百分之几 @param {any} r @param {number} rate */
  const rateText = (r, rate) => fmtTimes(rate, r.unit === 'pct' ? 'cash' : 'pt');
  /**
   * 排名以外要说的几句：上限（多少、多久一期；几类、几条规则合用一个上限的说合计；超过以后几倍，算得出才写）和这一期还剩多少（自己记的）/ 没记 / 起止待确认（都按没超过算）；
   * 比它高、但要满足条件 / 激活以后才有的、要有 Prime 会员 / 用 Apple Pay 才有的；要在指定渠道订才有的；这一期用不上的（上限用完了、没激活）
   * @param {any} r @returns {string[]}
   */
  function extraLines(r) {
    const out = [];
    if (r.cap && r.rule) {
      const line = t(capShared(r.rule) ? 'earn.capLineShared' : 'earn.capLine', { usd: fmtUsd(r.cap.usd, { cents: false }), per: t('earn.per.' + r.cap.per) });
      // 超过以后几倍：core 从结构化的规则算出来的（和上限用完了时排名用的是同一条）；算不出就不写数
      const cap = r.after ? t('earn.capAfter', { cap: line, rate: rateText(r, r.after.rate) }) : line;
      out.push(r.cap.pending ? t('earn.capPendingRow', { cap })
        : r.cap.left != null ? t('earn.capLeft', { cap, left: fmtUsd(r.cap.left) }) : t('earn.capNoLog', { cap }));
    }
    for (const s of r.skipped || []) out.push(t(s.why === 'capFull' ? 'earn.skipCap' : 'earn.skipActive', { rate: rateText(r, s.rate) }));
    for (const m of r.maybe || []) {
      if (m.why === 'prime') { out.push(t('earn.maybePrime', { rate: rateText(r, m.rate) })); continue; }
      if (m.why === 'applePay') { out.push(t('earn.maybeApplePay', { rate: rateText(r, m.rate) })); continue; }
      // 一家银行的分类没写这张卡：那一类更划算的只说一句（没确认，不排名）；不确定是哪种买法：别的买法更划算的说一句
      if (m.why === 'cat') { out.push(t('earn.maybeCat', { rate: rateText(r, m.rate), cat: t('cat.' + m.cat) })); continue; }
      if (m.why === 'channel') { out.push(t('earn.maybeChannel', { rate: rateText(r, m.rate), channel: chLabel(m.channel) })); continue; }
      const note = text(m.rule && m.rule.note, lang);
      out.push(m.why === 'activate' ? t('earn.maybeActivate', { rate: rateText(r, m.rate) }) : note ? t('earn.maybeCond', { rate: rateText(r, m.rate), note }) : t('earn.maybeCondBare', { rate: rateText(r, m.rate) }));
    }
    for (const c of r.channels || []) {
      const note = text(c.rule.note, lang);
      out.push(note ? t('earn.channel', { rate: rateText(r, c.rate), note }) : t('earn.channelBare', { rate: rateText(r, c.rate) }));
    }
    return out;
  }
  /**
   * 一行：名次（一样划算的名次一样）、卡面、短名、几倍和哪种积分、条件和上限；右边每美元约几美分；下面是排名以外要说的几句。
   * 规则自己的说明照写（「要用 Apple Pay」这种会改变能不能拿到）；有结构化上限的，上限在下面那一行写（多少、哪种期、合计、超过以后几倍），
   * 资料库那句上限的原话（首年怎么算这种）不在排名里重复，卡片页「怎么攒点」里照样有。
   * 查商家时多一个小标签：这一行是商家专属的规则，还是按哪个类别算的
   * @param {any} r @param {number} rank @param {string} [tag]
   */
  function row(r, rank, tag = '') {
    const prog = program(r.program);
    const rule = r.rule || {};
    const notes = [text(r.merchantRule ? r.merchantRule.note : rule.note, lang), r.cap && r.rule ? '' : text(rule.cap, lang), rule.portal ? t('earn.portal') : '',
      r.card.boost > 0 ? t('earn.boost', { n: r.card.boost }) : ''].filter(Boolean).join(' · ');
    const more = extraLines(r);
    return h('li.group-row.earn-row' + (rank === 1 ? '.top' : ''), null,
      h('span.earn-rank.num', null, String(rank)),
      cardFaceEl(r.card, { size: 'mini' }),
      h('span.rec-main', null,
        h('span.rec-title', null, cardShort(r.card) || t('card.untitled')),
        h('span.earn-rate', null, h('b.num', null, fmtTimes(r.rate, r.unit === 'pct' ? 'cash' : 'pt')), prog ? ' ' + text(prog.name, lang) : '',
          tag ? [' ', h('span.tag.earn-tag' + (r.source === 'merchant' ? '.on' : ''), null, tag)] : null),
        notes ? h('span.earn-note', null, notes) : null,
        more.map(x => h('span.earn-note.earn-more', null, x))),
      // 返现就是那么多钱（3% 是每美元 3¢）；点数按估值算，写「约」
      h('span.earn-val', null, h('span.earn-cents.num', null, r.unit === 'pct' ? fmtCents(r.cents) : t('earn.about', { c: fmtCents(r.cents) })),
        h('span.earn-per', null, t('earn.perDollar'))));
  }
  /** 名次按「比它划算的有几张」算：一样划算的并列（1、1、3） @param {any[]} rows */
  const ranked = rows => rows.map(r => [r, 1 + rows.filter(x => x.cents > r.cents).length]);

  /** 重画结果，返回排好的几行 */
  function paint() {
    // 看的那一家不在了（撤销了新建、别的设备删的）：先回到看类别，再画按钮（类别按钮照样标出选中的）
    if (mode.kind === 'mine' && !myMerchantOf(ctx.state, mode.key)) toCat();
    paintChips();
    paintMine();
    return mode.kind === 'merchant' ? paintMerchant() : mode.kind === 'mine' ? paintMineResult() : paintCat();
  }
  /** 回到看类别（上次看的那一类），地址栏跟着换 */
  function toCat() {
    mode = { kind: 'cat', cat, key: '', channel: '' };
    ctx.replaceHash('/earn?c=' + cat);
  }
  /** 类别下面那一排自己记的商家；选中的 aria-pressed */
  function paintMine() {
    const list = myMerchants(ctx.state);
    mySlot.replaceChildren(...(list.length ? [h('p.earn-my-h', null, t('earn.my.h')),
      h('div.chips.earn-my', { role: 'group', 'aria-label': t('earn.my.h') }, list.map(m => h('button.chip', {
        type: 'button', 'aria-pressed': String(mode.kind === 'mine' && mode.key === m.id), dataset: { fid: 'earn-my-' + m.id, my: m.id }, onclick: () => openMine(m.id) }, m.name)))] : []));
  }
  function paintCat() {
    scope.textContent = t('earn.scope', { list: merchantList() });
    srcSlot.replaceChildren();
    const b = catBody(cat);
    results.replaceChildren(h('h2.group-h#earn-results-h', null, t('cat.' + cat)), ...b.nodes);
    return b.rows;
  }
  /**
   * 自己记的一家：名字、「自己记的：按某一类比较，以账单为准」、备注、修改 / 删除，下面照那一类排（和看类别一样）。
   * 不在了（删了、别的设备删的）回到看类别；记的类别资料库里不认得了的说一声，能改
   */
  function paintMineResult() {
    const m = /** @type {any} */ (myMerchantOf(ctx.state, mode.key));
    ctx.replaceHash('/earn?my=' + m.id);
    scope.textContent = t('earn.scope', { list: merchantList() });
    srcSlot.replaceChildren();
    const known = KEYS.has(m.cat);
    const b = known ? catBody(m.cat) : { rows: [], nodes: [h('p.card.earn-empty', null, t('earn.my.catGone'))] };
    results.replaceChildren(...[
      h('h2.group-h#earn-results-h', null, m.name),
      known ? h('p.group-foot.earn-my-lead', null, t('earn.my.lead', { cat: t('cat.' + m.cat) })) : null,
      m.note ? h('p.group-foot.earn-my-note', null, m.note) : null,
      h('div.earn-my-acts', null,
        h('button.btn.small', { type: 'button', dataset: { fid: 'earn-my-edit' }, onclick: () => mySheet(m) }, t('common.edit')),
        h('button.btn.small', { type: 'button', dataset: { fid: 'earn-my-remove' }, onclick: () => removeMine(m) }, t('common.delete'))),
      ...b.nodes].filter(Boolean));
    return b.rows;
  }
  /**
   * 记一家 / 改一家：名字、按哪一类比较（说明发卡行按商户类别码入账，以账单为准）、备注。改了没存关面板先问
   * @param {{ id?: string, name?: string, cat?: string, note?: string }} start
   */
  function mySheet(start) {
    const s0 = { id: start.id || '', name: start.name || '', cat: start.cat || '', note: start.note || '' };
    const nameIn = h('input.f-in', { type: 'text', value: s0.name, autocomplete: 'off', enterkeyhint: 'done', dataset: { fid: 'earn-my-name' } });
    const catSel = h('select.f-in', { dataset: { fid: 'earn-my-cat' } },
      h('option', { value: '', selected: !s0.cat }, t('earn.my.catPick')), CATEGORIES.map(c => h('option', { value: c.key, selected: c.key === s0.cat }, t('cat.' + c.key))));
    const noteIn = h('textarea.f-in', { rows: 2, dataset: { fid: 'earn-my-note' } });
    noteIn.value = s0.note;
    const rows = { name: field(t('earn.my.name'), nameIn), cat: field(t('earn.my.cat'), catSel, { help: t('earn.my.catHelp') }), note: field(t('earn.my.note'), noteIn) };
    /** @type {any} */
    let sh = null;
    function save() {
      const v = { id: s0.id, name: String(nameIn.value || ''), cat: String(catSel.value || ''), note: String(noteIn.value || '') };
      const err = validateMyMerchant(ctx.state, v);
      showErr(rows.name, err.name || null, err.catalog ? { name: err.catalog } : undefined);
      showErr(rows.cat, err.cat || null);
      if (err.name) { nameIn.focus(); return; }
      if (err.cat) { catSel.focus(); return; }
      sh.close();
      const saved = ctx.mutate((/** @type {any} */ st) => saveMyMerchant(st, v, Date.now()), { undoLabel: t(s0.id ? 'earn.my.changed' : 'earn.my.saved', { name: v.name.trim() }) });
      if (!saved) return;
      openMine(saved.id);
      // 打开面板的按钮（「记下…」「编辑」）重画以后没了：焦点给这一家的「编辑」（app 的 onChange 重画以后也放回它）
      focusFid('earn-my-edit');
    }
    nameIn.addEventListener('keydown', onEnter(save));
    nameIn.addEventListener('input', () => showErr(rows.name, null));
    catSel.addEventListener('change', () => showErr(rows.cat, null));
    sh = ctx.sheet(h('div.form.earn-my-form', null, rows.name, rows.cat, rows.note), {
      title: t(s0.id ? 'earn.my.editTitle' : 'earn.my.addTitle'), cls: 'earn-my-sheet',
      foot: [h('button.btn', { type: 'button', onclick: () => sh.close() }, t('common.cancel')), h('button.btn.primary', { type: 'button', dataset: { fid: 'earn-my-save' }, onclick: save }, t('common.save'))],
      beforeClose: discardGuard(ctx, () => nameIn.value !== s0.name || catSel.value !== s0.cat || noteIn.value !== s0.note, () => sh),
    });
    nameIn.focus();
  }
  /** 删一家：先问，10 秒内能撤销；回到看类别，焦点给搜索框 @param {any} m */
  async function removeMine(m) {
    const ok = await ctx.confirm({ title: t('earn.my.removeQ', { name: m.name }), message: t('earn.my.removeMsg'), confirmLabel: t('common.delete'), danger: true });
    if (!ok) return;
    toCat();
    ctx.mutate((/** @type {any} */ st) => removeMyMerchant(st, m.id, Date.now()), { undoLabel: t('earn.my.removed', { name: m.name }) });
    announce(paint());
    input.focus();
  }
  /** 焦点给带这个 data-fid 的控件（在这一页里）；没有 → false @param {string | null} fid */
  function focusFid(fid) {
    const el = fid ? main.querySelector(`[data-fid="${fid}"]`) : null;
    if (el) el.focus({ preventScroll: true });
    return !!el;
  }
  /** 一个类别的排名和下面几句（看类别、看自己记的商家共用） @param {string} key */
  function catBody(key) {
    const rows = bestCards(ctx.state, key, ctx.today());
    const open = openCards(ctx.state);
    // 没有攒点资料的卡（资料库里没有、自己也没写）不列（core/earn.js）：说一声，免得以为漏了
    const unlisted = unrankedCount(ctx.state);
    const visa = VISA_ONLY.has(key);
    const empty = !open.length ? t('earn.noCards') : visa && open.some(c => product(c.product)) ? t('earn.noVisa') : t('earn.noRules');
    // 商店卡只在自己那一家用：不在类别里比，说一声
    const stores = storeCardCount(ctx.state);
    const notes = [rows.length && visa ? t('earn.visaOnly') : '', rows.length && unlisted ? t('earn.unlisted', { n: unlisted }) : '', stores ? t('earn.storeCards', { n: stores }) : ''].filter(Boolean);
    return { rows, nodes: [rows.length ? h('ul.group.earn-list', null, ranked(rows).map(([r, n]) => row(r, n))) : h('p.card.earn-empty', null, empty),
      ...notes.map(x => h('p.group-foot', null, x))] };
  }
  /** 条件（这台设备记着的）：Prime 会员 yes / no / unknown，付款方式 applePay / card / unknown */
  const cond = () => ({ prime: 'unknown', pay: 'unknown', ...(ctx.local.earnCond || {}) });
  function paintMerchant() {
    scope.textContent = t('earn.mScope');
    const m = merchantOf(mode.key);
    if (!m) return [];
    const r = merchantCards(ctx.state, m.key, { channel: mode.channel, cond: cond(), day: ctx.today() });
    const ch = r.channel;
    if (mode.channel !== ch.key) mode.channel = ch.key;
    ctx.replaceHash('/earn?m=' + m.key + '&ch=' + ch.key);
    // 几种买法：一排按钮（只有一种就不画）
    const chBtns = m.channels.length > 1 ? h('div.seg.earn-ch', { role: 'group', 'aria-label': t('earn.mChannel') }, m.channels.map(c => h('button', {
      type: 'button', 'aria-pressed': String(c.key === ch.key), class: c.key === ch.key ? 'on' : null, dataset: { fid: 'earn-ch-' + c.key },
      onclick: () => { mode.channel = c.key; announce(paint()); } }, text(c.label, lang)))) : null;
    // 会影响结果的条件才问；不确定的按保守的算
    const asks = r.asks.map(a => condRow(a));
    // 按类别算的：写实际用上的是哪一类（这一类、它的上级），只拿到基础倍数的写「按基础倍数」
    // 按的不是这种买法的类别、而是写明了这张卡的那一类（paths）：写依据（官方点名 / 按条款推导）
    const tagOf = (/** @type {any} */ x) => {
      if (x.source === 'merchant') return t('earn.tagMerchant', { name: m.name });
      const at = x.cat || ch.cat;
      const hit = x.rule && !x.rule.pick ? catChain(at).find(k => x.rule.cats.includes(k)) || 'other' : at;
      if (hit === 'other' && at !== 'other') return t('earn.tagBase');
      return x.basis ? t('earn.tagCatBasis', { cat: t('cat.' + hit), basis: t('earn.basis.' + x.basis) }) : t('earn.tagCat', { cat: t('cat.' + hit) });
    };
    const accept = ch.accept ? listJoin(ch.accept.map(n => NETWORK[n]), lang) : '';
    const notes = [
      ch.note ? text(ch.note, lang) : '',
      r.refused.length ? t('earn.refused', { n: r.refused.length, accept: accept ? t('earn.acceptOnly', { list: accept }) : t('earn.refusedStore') }) : '',
      r.unknownNetwork.length ? t('earn.unknownNet', { n: r.unknownNetwork.length }) : '',
      r.stores ? t('earn.storeCards', { n: r.stores }) : '',
      m.note ? text(m.note, lang) : '',
    ].filter(Boolean);
    const body = ch.none
      ? h('p.card.earn-empty.earn-none', null, text(ch.note, lang))
      : r.rows.length ? h('ul.group.earn-list', null, ranked(r.rows).map(([x, n]) => row(x, n, tagOf(x)))) : h('p.card.earn-empty', null, openCards(ctx.state).length ? t('earn.mEmpty') : t('earn.noCards'));
    // replaceChildren 会把 null 写成字「null」：先去掉
    results.replaceChildren(...[
      h('h2.group-h#earn-results-h', null, m.name),
      chBtns,
      asks.length ? h('div.earn-conds', null, asks, h('p.group-foot.earn-cond-hint', null, t('earn.condHint'))) : null,
      body,
      ...(ch.none ? notes.slice(1) : notes).map(x => h('p.group-foot', null, x))].filter(Boolean));
    srcSlot.replaceChildren(srcDetails(m));
    return ch.none ? [] : r.rows;
  }
  /**
   * 最下面的「资料来源与核对详情」（默认收起）：这一家自己的核对记录（SHARED_CHECKS 的 merchant:<key>，和卡的不混）、待联网确认的、哪天查阅的官方资料、出处
   * @param {any} m
   */
  function srcDetails(m) {
    const label = (/** @type {string} */ k) => { const c = m.channels.find((/** @type {any} */ x) => x.key === k); return c ? text(c.label, lang) : k; };
    // 待确认里的「rule:<序号>」页面上没有编号：写成哪张卡、几倍（「Prime Visa 5%」）
    const ruleName = (/** @type {string} */ n) => { const r = m.rules[Number(n)], p = r && product(r.product);
      return r ? `${(p && (p.short || p.name)) || r.product} ${fmtTimes(r.rate, unitForCard({ product: r.product }) === 'pct' ? 'cash' : 'pt')}` : ''; };
    const name = (/** @type {string} */ kind, /** @type {string} */ k) => (kind === 'channel' ? label(k) : kind === 'rule' ? ruleName(k) : '');
    const pending = (m.pending || []).map((/** @type {any} */ p) => {
      const [kind, k] = String(p.on).split(':');
      const s = text(p.text, lang);
      return s ? (kind === 'channel' ? t('earn.src.onChannel', { what: label(k), text: s }) : s) : '';
    }).filter(Boolean);
    const srcs = [...new Set([...(m.sources || []), ...(m.rules || []).flatMap((/** @type {any} */ r) => r.src || []),
      ...m.channels.flatMap((/** @type {any} */ c) => (c.paths || []).flatMap((/** @type {any} */ p) => p.src || []))])];
    // 比较依据：某种买法写明了哪几张卡另外按哪一类比（官方点名、按条款推导）；没写卡的那一类不列（页面上那一句「如果按…入账」就是它）
    const basis = m.channels.flatMap((/** @type {any} */ c) => (c.paths || []).filter((/** @type {any} */ p) => p.products.length).map((/** @type {any} */ p) => t('earn.src.basisLine', {
      channel: text(c.label, lang), cards: listJoin(p.products.map((/** @type {string} */ id) => { const pr = product(id); return pr ? pr.short || pr.name : id; }), lang),
      cat: t('cat.' + p.cat), basis: t('earn.basis.' + p.basis) })));
    return h('footer.cd-foot.earn-src-foot', null, h('details.cd-src-details.earn-src', { open: srcOpen || null, ontoggle: (/** @type {any} */ e) => { srcOpen = !!e.target.open; } },
      h('summary', { dataset: { fid: 'earn-src' } }, h('span', null, t('card.det.h')), h('span.cd-src-sep', { 'aria-hidden': 'true' }, '·'),
        h('span.cd-src-status', null, t('card.src.s.' + sharedKind('merchant:' + m.key)))),
      h('p', null, sharedCheckLine('merchant:' + m.key, lang, name)),
      basis.length ? h('div.cd-det-part', null, h('h3.cd-subh', null, t('earn.src.basisH')), h('ul.earn-src-pending', null, basis.map(x => h('li', null, x)))) : null,
      pending.length ? h('div.cd-det-part', null, h('h3.cd-subh', null, t('earn.src.pendingH')), h('ul.earn-src-pending', null, pending.map(x => h('li', null, x)))) : null,
      isDay(m.seen) ? h('p', null, t('earn.src.seen', { date: fmtDate(m.seen, lang) })) : null,
      srcLinks(srcs)));
  }
  /** 一个条件：标题 + 三个按钮（有 / 没有 / 不确定），选了记在这台设备上、重画 @param {string} a */
  function condRow(a) {
    const c = cond();
    const opts = a === 'prime' ? ['yes', 'no', 'unknown'] : ['applePay', 'card', 'unknown'];
    const cur = /** @type {any} */ (c)[a];
    return h('div.earn-cond', null, h('span.earn-cond-h', null, t('earn.cond.' + a)),
      h('div.seg.earn-cond-seg', { role: 'group', 'aria-label': t('earn.cond.' + a) }, opts.map(v => h('button', {
        type: 'button', 'aria-pressed': String(cur === v), class: cur === v ? 'on' : null, dataset: { fid: `earn-cond-${a}-${v}` },
        onclick: () => { ctx.setLocal({ earnCond: { ...cond(), [a]: v } }); announce(paint()); } }, t(`earn.cond.${a}.${v}`)))));
  }

  paint();
  // 数据变了只重画结果：焦点在被重画的控件上的（「编辑」、类别下面那一排），放回新画的同一个
  return { onChange() {
    const a = document.activeElement, fid = a && a.dataset && main.contains(a) ? a.dataset.fid : null;
    paint();
    if (fid && !main.contains(document.activeElement)) focusFid(fid);
  } };
}
