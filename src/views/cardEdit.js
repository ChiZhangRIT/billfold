// 添加 / 编辑信用卡（#/c/new、#/c/<id>/edit）：外壳（顶栏「取消 · 标题 · 保存」、草稿、离开前问、别的设备改了怎么办）在 ui/editPage.js，这里只管表单。
// 从上到下：
//   资料库里的卡：一整行的按钮（卡面的小图、短名、全名小字），点了打开选卡面板（ui/productPicker.js）。新建时没有草稿就一打开先弹它
//     （关掉面板 = 自己填），地址带 ?product=<id> 时直接选好那张。选了资料库的卡：名字、发卡行、年费空着就跟着资料库（存 '' / null），
//     输入框里的占位字写着资料库的（「跟着资料：Marriott Brilliant」「跟着资料：$650」）；卡种多一个「跟资料」
//   这张卡：尾号（没选资料库的卡时还有名字、发卡行、年费、卡种：没有资料可跟，是要自己写的）
//   状态和日期：状态（正常持卡 / 刚开卡消费中 / 已关卡）、开卡日期、关卡日期（已关卡或者填了才显示）
//   更多设置（收起来的，form.more；以前改得和资料库不一样、保存时里面有错就展开；收起只是不显示，值照样存）：选了资料库的卡时的名字、发卡行（空着跟着资料库）、
//     发卡行那一格跟随还是自定义、年费（写了数就是自己的，0 也是；连着资料库时有「用资料库的年费」把它清空 = 以后跟着资料库；导入时被自动改成跟着资料库的，
//     这里说一句、能确认）、卡种（跟资料 / 个人卡 / 商业卡 → business null / false / true）、计不计入 5/24（自动 / 计入 / 不计入）、
//     AU 附属卡（勾了才露出 AU 的备注）、卡年从哪天开始（MM-DD）、加成（BoA Preferred Rewards）
//   开卡奖励（申请时那一份 offer：资料核对、新客 offer 都不改它）：奖励；写了奖励（或者别的几项有值）才露出要求（自己写的一句话；以前导入的条件原文里
//     还有、「要求」里没有的，下面说一句、能补进来）、要消费多少、开卡后几个（月 / 天）以内（单位照条款：90 天和 3 个月不一样）、
//     起算日不是开卡日（批准、激活、账单日：不估截止日）、截止日期（空着时下面写着按开卡日期估出来的那天）、已经花了多少、
//     奖励进度（待确认 / 未达标 / 已达标 / 已到账 + 到账日期；新写的奖励要自己选一个，不按卡的状态猜；以前的记录不改就照原样；旧版推断的说一句）、
//     依据、条款的持有要求和原话、附带的权益（ui/offer.js）
//   换了资料库的卡（已有的卡）：保存前问是「改正：原来连错了」还是「产品变更：升级 / 降级」（记下哪天换的；开卡日期不变，以前的福利记录还算在原来那张卡下面）
//   策略与笔记、提醒（ui/reminders.js）；已有的卡最下面「删除这张卡」（10 秒内能撤销，之后在「最近删除」里）
// 地址带 ?focus=notes / req（复核里的「编辑笔记」「去编辑」）：打开时焦点给「策略与笔记」/「要求」
// 检查、保存是 core/cards.js 的 validateCard / saveCard（只写编辑页管的字段：隐藏的福利、自己加的福利留原来的）；
// 新建的存好以后换成那张卡的页面（替换掉 #/c/new），改的回到上一页。
import { h, icon } from '../ui/dom.js';
import { t } from '../i18n.js';
import { editPage, fixWorking, focusAsked } from '../ui/editPage.js';
import { pickProduct } from '../ui/productPicker.js';
import { remindersField, fixReminders } from '../ui/reminders.js';
import { productFaceEl } from '../ui/cardTile.js';
import { offerWorking, offerInput, offerSpecial, offerRows, legacyNote } from '../ui/offer.js';
import { legacyReqOf } from '../core/review.js';
import { liveCard, blankCard, validateCard, saveCard, cardName, deadlineOf, status524, CARD_STATUS, issuerFollows, BONUS_STAGES, bonusProgress, stageOf, subStage, hasSub, stageRequired } from '../core/cards.js';
import { product, issuer, productFee, namesProduct } from '../core/catalog.js';
import { fmtUsd, readNumber } from '../core/money.js';
import { fmtDate, monthDayOf, isDay } from '../core/days.js';
import { str, safeKey, reqBody, isObj } from '../core/util.js';

export const DRAFT_PREFIX = 'billfold.draft.card.';
/** 加成的几档（Bank of America Preferred Rewards）；别处写进来的别的数照样留着一项 */
const BOOSTS = ['25', '50', '75'];
const num = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
/** 草稿里读出来的、有固定取值的字段（fixWorking 用） */
const SPECIAL = {
  status: (/** @type {unknown} */ v) => (CARD_STATUS.includes(/** @type {any} */ (v)) ? v : 'active'),
  reminders: (/** @type {unknown} */ v) => fixReminders(v),
  'sub.unit': (/** @type {unknown} */ v) => (v === 'days' ? 'days' : 'months'),
  'sub.progress': (/** @type {any} */ v) => (isObj(v) && (BONUS_STAGES.includes(v.stage) || v.stage === '')
    ? { stage: v.stage, paid: str(v.paid), met: str(v.met), hadMet: !!v.hadMet, changed: !!v.changed } : { stage: '', paid: '', met: '', hadMet: false, changed: false }),
  check: (/** @type {unknown} */ v) => (Array.isArray(v) ? v.filter(k => safeKey(k)) : []),
  ...offerSpecial('sub.'),
};

/**
 * 卡 → 编辑页的工作副本：输入框里的字（年费、金额、月数是字，没写是 ''）、开关，开卡奖励拆成 'sub.offer' 这样的键（和 validateCard 的错误键一样）
 * @param {any} c
 */
export function cardWorking(c) {
  const s = c.sub || {};
  const days = typeof s.days === 'number' && s.days > 0;
  return {
    product: str(c.product), name: str(c.name), issuer: str(c.issuer), bankMode: str(c.bankMode), ending: str(c.ending), status: CARD_STATUS.includes(c.status) ? c.status : 'active',
    openDate: str(c.openDate), closeDate: str(c.closeDate), fee: num(c.fee), business: c.business === true ? true : c.business === false ? false : null,
    count524: c.count524 === true ? true : c.count524 === false ? false : null,
    au: c.au === true, auNote: str(c.auNote), anniv: str(c.anniv), boost: num(c.boost),
    'sub.offer': str(s.offer), 'sub.req': reqBody(s.req), 'sub.spend': num(s.spend),
    // 期限是一个数 + 单位（个月 / 天）：条款写的是天就存天
    'sub.n': days ? num(s.days) : num(s.months), 'sub.unit': days ? 'days' : 'months', 'sub.basis': s.basis === 'unclear',
    'sub.by': str(s.by), 'sub.spent': num(s.spent),
    // 奖励进度：记录上的达标、到账（stage 是给人选的那一种）。没有奖励的是 ''：新写奖励时要自己选，不替人猜
    // 旧版推断的到账（check 里有 'paid'）也是 ''：用「已到账？」那一项占着，选了任何一种才算确认过
    'sub.progress': { stage: hasSub(c) && !(Array.isArray(c.check) && c.check.includes('paid')) ? subStage(c) : '', paid: s.paid === 'yes' || s.paid === 'no' ? s.paid : '', met: str(s.met), hadMet: 'met' in s, changed: false },
    'sub.got': str(s.got), ...offerWorking(s, 'sub.'),
    notes: str(c.notes), reminders: fixReminders(c.reminders),
    check: Array.isArray(c.check) ? c.check.slice() : [],
  };
}

/**
 * 周年日的几种写法读成 MM-DD：1-9、1/9、01.09、0109、1月9日 都是 01-09（iPhone 的数字键盘上没有「-」）；认不出的原样交给 validateCard 报错
 * @param {unknown} s
 */
export function annivText(s) {
  const v = str(s).normalize('NFKC').trim();
  const m = /^(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/.exec(v) || /^(\d{2})(\d{2})$/.exec(v);
  return m ? m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0') : v;
}

/** 工作副本 → validateCard / saveCard 收的样子（数还是字，core 读） @param {Record<string, any>} w */
export function cardInput(w) {
  const days = w['sub.unit'] === 'days';
  // 没碰进度：原样交回（以前的记录没有 met 的不补）；选过：照选的那一种，改回上一步时清掉后一步
  const pr = w['sub.progress'];
  const payout = pr.changed ? bonusProgress(pr.stage) : { paid: pr.paid, ...(pr.hadMet ? { met: pr.met } : {}) };
  return {
    product: w.product, name: w.name, issuer: w.issuer, bankMode: w.bankMode, ending: w.ending, status: w.status,
    openDate: str(w.openDate).trim(), closeDate: str(w.closeDate).trim(), fee: w.fee, business: w.business, count524: w.count524, au: w.au,
    auNote: w.au ? w.auNote : '', anniv: annivText(w.anniv), boost: w.boost,
    sub: { offer: w['sub.offer'], req: w['sub.req'], spend: w['sub.spend'], months: days ? '' : w['sub.n'], days: days ? w['sub.n'] : '',
      basis: w['sub.basis'] ? 'unclear' : '', by: str(w['sub.by']).trim(), spent: w['sub.spent'],
      ...payout, got: payout.paid === 'yes' ? str(w['sub.got']).trim() : '', ...offerInput(w, 'sub.') },
    notes: w.notes, reminders: w.reminders, check: w.check,
  };
}

/**
 * 换了资料库的卡：是改正（原来连错了）还是产品变更（升级 / 降级，同一个账户）。产品变更要写哪天换的（默认今天），可以写一句备注。
 * 改正 → input 原样；产品变更 → input 带上 change；关掉 → null（不存）
 * @param {any} ctx @param {any} prev 现在的卡 @param {any} input
 * @returns {Promise<any | null>}
 */
function askChangeIn(ctx, prev, input) {
  return new Promise(resolve => {
    const from = product(prev.product), to = product(input.product);
    const fromName = from ? from.short || from.name : t('card.changeCustom'), toName = to ? to.short || to.name : t('edit.prod.none');
    const dateIn = h('input.f-in.ed-date', { type: 'date', value: ctx.today(), dataset: { fid: 'chg-date' } });
    const noteIn = h('input.f-in', { type: 'text', maxlength: 200, autocomplete: 'off', placeholder: t('chg.notePh'), dataset: { fid: 'chg-note' } });
    const err = h('p.f-err', { role: 'alert', hidden: true });
    const more = h('div.chg-more', { hidden: true }, h('label.f-label', null, t('chg.date')), dateIn, err, h('label.f-label', null, t('chg.note')), noteIn,
      h('p.f-help', null, t('chg.help')));
    let settled = false;
    /** @param {any} v */
    const done = v => { if (settled) return; settled = true; resolve(v); sh.close(); };
    const fixBtn = h('button.btn.block', { type: 'button', dataset: { fid: 'chg-fix' }, onclick: () => done(input) }, t('chg.fix'));
    const pcBtn = h('button.btn.block', { type: 'button', dataset: { fid: 'chg-pc' }, onclick: () => { more.hidden = false; pcBtn.hidden = true; fixBtn.hidden = true; go.hidden = false; dateIn.focus(); } }, t('chg.pc'));
    const go = h('button.btn.primary', { type: 'button', hidden: true, dataset: { fid: 'chg-go' }, onclick: () => {
      const d = String(dateIn.value || '').trim();
      if (!isDay(d)) { err.hidden = false; err.textContent = t('edit.err.changeDate'); dateIn.focus(); return; }
      done({ ...input, change: { date: d, note: noteIn.value } });
    } }, t('common.save'));
    const sh = ctx.sheet(h('div.form.chg-form', null, h('p.confirm-msg', null, t('chg.msg', { from: fromName, to: toName })), fixBtn, pcBtn, more), {
      title: t('chg.title'),
      foot: [h('button.btn', { type: 'button', onclick: () => done(null) }, t('common.cancel')), go],
      onClose: () => { if (!settled) { settled = true; resolve(null); } },
    });
    fixBtn.focus();
  });
}

/** @param {{ storage?: any, askChange?: typeof askChangeIn }} [deps] 测试用：假的 localStorage、假的「改正还是产品变更」 */
export function render(main, params, ctx, deps = {}) {
  const askChange = (/** @type {any} */ prev, /** @type {any} */ input) => (deps.askChange || askChangeIn)(ctx, prev, input);
  const isNew = params.sub === 'new';
  const id = isNew ? null : params.id;
  const rec = id ? liveCard(ctx.state, id) : null;
  if (!isNew && !rec) {
    // 地址里的卡不在了（删掉了、地址不对）：等这次挂载做完再换页
    queueMicrotask(() => { ctx.navigate('/cards', { replace: true }); ctx.toast(t('edit.cardGone')); });
    return undefined;
  }
  const lang = ctx.lang();
  const query = params.query || {};
  const preset = isNew && product(query.product) ? String(query.product) : '';
  const blank = () => cardWorking(blankCard(preset));
  const current = () => { if (isNew) return blank(); const c = liveCard(ctx.state, id); return c ? cardWorking(c) : null; };
  // 「资料库里的卡」那一行：新建、还没选过写「选择资料库里的卡…」；选过（关掉自动弹出的面板也算）、已有的卡、接着草稿改的新卡
  // （有草稿就是已经选过了：新建一打开就弹面板）写「资料库里没有，自己填」
  let chose = !isNew || !!preset;
  const picked = (/** @type {any} */ form) => chose || form.resumed;
  let picking = false, unmounted = false;
  const name = rec ? cardName(rec) || t('card.untitled') : '';
  const path = (/** @type {string} */ x) => '/c/' + encodeURIComponent(x);

  /** 打开选卡面板；auto：新建时自动弹的（关掉 = 自己填，焦点给名字；选了焦点给尾号） @param {any} form @param {boolean} [auto] */
  async function choose(form, auto = false) {
    if (picking) return;
    picking = true;
    /** @type {string | null} */
    let r = null;
    try { r = await pickProduct(ctx, { current: picked(form) ? form.w.product : null }); } finally { picking = false; }
    if (unmounted) return;
    if (r === null && !auto) return;
    chose = true;
    if (r !== null) form.w.product = r;
    form.touched('product');
    if (auto) form.focusFid(r ? 'ed-ending' : 'ed-name');
  }

  function build(form) {
    const w = form.w;
    const prod = () => product(w.product);
    const field = form.field;
    const pair = (...kids) => h('div.ed-pair', null, kids);
    const card = (...kids) => h('div.ed-card', null, kids.filter(Boolean));
    const sec = (title, hid, ...kids) => h('section.ed-sec', null, h('h2.group-h', { id: hid || null }, title), kids.filter(Boolean));

    // ---------- 资料库里的卡 ----------
    const prodH = form.sid('prod'), prodTextId = form.sid('prod-text');
    const face = h('span.ed-prod-face');
    const prodText = h('span.ed-prod-text', { id: prodTextId });
    // 读屏念「资料库里的卡，Marriott Brilliant，Marriott Bonvoy Brilliant…」：组名 + 现在选的
    const prodBtn = h('button.group-row.go.ed-prod', { type: 'button', 'aria-labelledby': `${prodH} ${prodTextId}`, dataset: { fid: 'ed-product' }, onclick: () => choose(form) },
      face, prodText);
    const prodHelp = h('p.group-foot.ed-prod-help');
    function paintProduct() {
      const p = prod();
      face.replaceChildren(p ? productFaceEl(p, { size: 'mini' }) : h('span.ed-noface', { 'aria-hidden': 'true' }, icon(w.product ? 'alert' : 'card')));
      prodText.replaceChildren(...(p ? [h('span.ed-prod-name', null, p.short || p.name), h('span.ed-prod-full', null, p.name)]
        : w.product ? [h('span.ed-prod-name', null, t('edit.prod.unknown')), h('span.ed-prod-full', null, w.product)]
        : [h('span.ed-prod-name' + (picked(form) ? '' : '.ed-prod-choose'), null, t(picked(form) ? 'edit.prod.none' : 'edit.prod.choose'))]));
      prodHelp.textContent = p ? t('edit.prod.help') : picked(form) ? t('edit.prod.noneHelp') : '';
      prodHelp.hidden = !prodHelp.textContent;
    }

    // ---------- 这张卡 ----------
    const nameIn = form.text('name', { maxlength: 200 });
    const issuerIn = form.text('issuer', { maxlength: 100 });
    const nameRow = field('name', t('edit.name'), nameIn);
    const issuerRow = field('issuer', t('edit.issuer'), issuerIn);
    // 连着资料库的卡：发卡行那一格跟随资料库（换发卡行生效后跟着变）还是用自己写的；自己写的字一直留着（申请时记的），不清掉
    const bankSeg = form.seg('bankMode', [['catalog', t('edit.bankFollow')], ['custom', t('edit.bankCustom')]],
      { shown: () => (issuerFollows(cardInput(w)) ? 'catalog' : 'custom'), label: t('edit.bankMode') });
    const bankHelp = h('p.f-help.ed-live');
    const bankRow = field('', t('edit.bankMode'), bankSeg, { extra: bankHelp });
    const endingRow = field('ending', t('edit.ending'), form.text('ending', { maxlength: 40, placeholder: t('edit.endingPh'), autocapitalize: 'off', spellcheck: 'false' }));

    // ---------- 状态和日期 ----------
    const statusRow = field('status', t('edit.status'), form.seg('status', CARD_STATUS.map(s => [s, t('card.status.' + s)])));
    const openRow = field('openDate', t('edit.openDate'), form.date('openDate'), { help: t('edit.openHelp') });
    const closeRow = field('closeDate', t('edit.closeDate'), form.date('closeDate'));

    // ---------- 年费和卡种 ----------
    const feeIn = form.text('fee', { inputmode: 'decimal', maxlength: 20 });
    const feeHelp = h('p.f-help');
    // 「用资料库的年费」：清空 = 以后跟着资料库（资料库改了跟着变）；写了数（包括 0）就是自己的
    const feeFollow = h('button.link-btn.ed-fee-follow', { type: 'button', dataset: { fid: 'ed-fee-follow' },
      onclick: () => { w.fee = ''; feeIn.value = ''; w.check = w.check.filter(k => k !== 'fee'); form.touched('fee'); feeIn.focus(); } }, t('edit.feeFollowBtn'));
    // 导入时被自动改成跟着资料库的：说一句，确认跟着资料库 / 固定成现在的数
    const feeCheck = h('div.ed-check-note', { role: 'note' });
    const feeRow = field('fee', t('edit.fee'), feeIn, { extra: [feeHelp, feeFollow, feeCheck] });
    const kindChoices = () => [...(prod() ? [[null, t('edit.kindFollow')]] : []), [false, t('card.kind.personal')], [true, t('card.kind.business')]];
    // 没有资料库的卡时 null（跟资料）就是个人卡（core 的 isBusiness），显示成选中「个人卡」，不改存的值
    const kindSeg = form.seg('business', kindChoices(), { shown: (v) => (v === null && !prod() ? false : v) });
    const kindHelp = h('p.f-help');
    const kindRow = field('business', t('edit.kind'), kindSeg, { extra: kindHelp });
    const auRow = form.check('au', t('edit.au'), { help: t('edit.auHelp') });
    const auNoteRow = field('auNote', t('edit.auNote'), form.text('auNote', { maxlength: 100, placeholder: t('edit.auNotePh') }));
    const c524Help = h('p.f-help');
    const c524Row = field('count524', t('edit.count524'), form.seg('count524', [[null, t('edit.c524Auto')], [true, t('edit.c524Yes')], [false, t('edit.c524No')]]), { extra: c524Help });
    const annivIn = form.text('anniv', { maxlength: 10, autocapitalize: 'off', spellcheck: 'false' });
    const annivHelp = h('p.f-help');
    const annivRow = field('anniv', t('edit.anniv'), annivIn, { extra: annivHelp });
    const odd = w.boost && !BOOSTS.includes(w.boost) ? [[w.boost, '+' + w.boost + '%']] : [];
    const boostRow = field('boost', t('edit.boost'), form.select('boost', [['', t('edit.boostNone')], ...BOOSTS.map(n => [n, '+' + n + '%']), ...odd]), { help: t('edit.boostHelp') });

    // ---------- 开卡奖励 ----------
    const offerRow = field('sub.offer', t('edit.sub.offer'), form.text('sub.offer', { maxlength: 200, placeholder: t('edit.sub.offerPh') }), { help: t('edit.sub.offerHelp') });
    const reqIn = form.area('sub.req', { rows: 2, maxlength: 300, placeholder: t('edit.sub.reqPh') });
    const legacy = legacyReqOf('cards', rec);
    const reqRow = field('sub.req', t('edit.sub.req'), reqIn, { extra: legacyNote(form, 'sub.req', reqIn, legacy) });
    const spendRow = field('sub.spend', t('edit.sub.spend'), form.text('sub.spend', { inputmode: 'decimal', maxlength: 20, placeholder: t('edit.sub.spendPh') }));
    // 期限：一个数 + 单位。错误键是 core 的 sub.months / sub.days（看单位），都标在这一格
    const nIn = form.text('sub.n', { inputmode: 'numeric', maxlength: 4, placeholder: t('edit.sub.nPh'), 'aria-label': t('edit.sub.window') });
    const unitSel = form.select('sub.unit', [['months', t('edit.sub.unitMonths')], ['days', t('edit.sub.unitDays')]], { 'aria-label': t('edit.sub.unit') });
    const winRow = field('sub.months', t('edit.sub.window'), nIn, { wrap: h('div.ed-win', null, nIn, unitSel) });
    form.register('sub.days', winRow);
    const basisRow = form.check('sub.basis', t('edit.sub.basis'), { help: t('edit.sub.basisHelp') });
    const byHelp = h('p.f-help');
    const byRow = field('sub.by', t('edit.sub.by'), form.date('sub.by'), { extra: byHelp });
    const spentRow = field('sub.spent', t('edit.sub.spent'), form.text('sub.spent', { inputmode: 'decimal', maxlength: 20, placeholder: '0' }));
    const paidHelp = h('p.f-help');
    // 奖励进度：四种明确的选择；新写的奖励一开始什么都没选（stageChoose 那一项只在没选时有），保存时要求选一个
    const stageChoose = w['sub.progress'].stage ? null : h('option', { value: '', selected: true, disabled: true }, t(w.check.includes('paid') ? 'edit.stageGuess' : 'edit.stageChoose'));
    const stageIn = h('select.f-in', { dataset: { fid: 'ed-sub-stage' }, onchange: () => {
      w['sub.progress'] = { ...w['sub.progress'], stage: stageIn.value, ...bonusProgress(stageIn.value), changed: true };
      if (stageChoose) stageChoose.remove();
      form.touched('sub.progress');
    } }, [stageChoose, ...BONUS_STAGES.map(v => h('option', { value: v, selected: v === w['sub.progress'].stage }, t('acct.stage.' + v)))]);
    const paidRow = field('sub.progress', t('edit.paid'), stageIn, { extra: paidHelp });
    const gotRow = field('sub.got', t('edit.receivedOn'), form.date('sub.got'));
    const subMore = h('div.ed-more', null, reqRow, pair(spendRow, winRow), basisRow, byRow, spentRow, paidRow, gotRow, ...offerRows(form, 'sub.', { kind: 'card', lang }));
    const anySub = () => ['sub.offer', 'sub.req', 'sub.spend', 'sub.n', 'sub.by', 'sub.spent', 'sub.got', 'sub.ref', 'sub.holdN', 'sub.holdNote'].some(k => str(w[k]).trim())
      || !!w['sub.progress'].stage || w['sub.perks'].length > 0;

    // ---------- 策略与笔记、提醒 ----------
    const notesH = form.sid('notes'), remH = form.sid('rem');
    const notesIn = form.area('notes', { rows: 4, placeholder: t('edit.notesPh'), 'aria-labelledby': notesH });
    const rem = remindersField(w.reminders, (list) => { w.reminders = list; form.touched('reminders'); }, { toast: ctx.toast, labelledBy: remH });
    const remErr = h('p.f-err', { role: 'alert', hidden: true });
    // 写了字没写日期的提醒：错误写在这一组下面，那几条的日期框标红，焦点给第一个
    form.register('reminders', { err: remErr, control: rem, mark: () => rem.check(), focusEl: () => rem.check() });

    // 改了东西以后跟着变的：资料库的卡换了 → 那一行、占位字、卡种；状态 → 关卡日期；开卡日期、月数 → 截止的说明、周年日的说明
    form.live((key) => {
      const all = key === null;
      if (all || key === 'product') {
        const p = prod();
        paintProduct();
        nameIn.placeholder = p ? t('edit.follow', { v: p.short || p.name }) : t('edit.namePh');
        const iss = p ? issuer(p.issuer) : null;
        issuerIn.placeholder = iss ? t('edit.follow', { v: iss.name }) : t('edit.issuerPh');
        bankRow.hidden = !iss;
        // 资料库没确认现行年费：占位字不写「跟着资料：免年费」
        feeIn.placeholder = p ? (p.fee == null ? t('edit.feeCatalogUnknown') : t('edit.follow', { v: p.fee > 0 ? fmtUsd(p.fee) : t('card.feeNone') })) : t('edit.feePh');
        if (!all) kindSeg.setChoices(kindChoices());
        kindHelp.textContent = p ? t('edit.kindIs', { kind: t(p.kind === 'business' ? 'card.kind.business' : 'card.kind.personal') }) : '';
        kindHelp.hidden = !p;
      }
      if (all || key === 'product' || key === 'fee' || key === 'status') {
        // 年费下面：空着是跟着资料库（关掉的卡写当时付的）；写了数是自己的，资料库改了也不变
        const p = prod(), mine = str(w.fee).trim() !== '';
        feeHelp.textContent = !p ? '' : p.fee == null ? (mine ? '' : t('edit.feeCatalogUnknownHelp'))
          : mine ? t('edit.feeMine', { v: p.fee > 0 ? fmtUsd(p.fee) : t('card.feeNone') }) : t(w.status === 'closed' ? 'edit.feeFollowClosed' : 'edit.feeHelpFollow');
        feeHelp.hidden = !feeHelp.textContent;
        feeFollow.hidden = !p || !mine || p.fee == null;
        const ask = !!p && typeof p.fee === 'number' && !mine && w.check.includes('fee');
        feeCheck.replaceChildren(...(ask ? [h('span', null, t('edit.feeGuess')), ' ',
          h('button.link-btn', { type: 'button', dataset: { fid: 'ed-fee-keep' }, onclick: () => { w.check = w.check.filter(k => k !== 'fee'); form.touched('fee'); feeIn.focus(); } }, t('edit.feeKeepFollow')), ' ',
          h('button.link-btn', { type: 'button', dataset: { fid: 'ed-fee-fix' }, onclick: () => { w.fee = String(p.fee); feeIn.value = w.fee; w.check = w.check.filter(k => k !== 'fee'); form.touched('fee'); feeIn.focus(); } },
            t('edit.feeFixTo', { v: fmtUsd(p.fee) }))] : []));
        feeCheck.hidden = !ask;
      }
      // 只在状态变了（和画好时）决定显示不显示：正在清空关卡日期时这一格不能在手指底下消失
      if (all || key === 'product' || key === 'bankMode' || key === 'issuer') {
        const iss = prod() ? issuer(prod().issuer) : null;
        bankSeg.paint();
        bankHelp.textContent = !iss ? '' : issuerFollows(cardInput(w)) ? t('edit.bankFollowHelp', { v: iss.name }) : t('edit.bankCustomHelp');
      }
      if (all || key === 'status') closeRow.hidden = !(w.status === 'closed' || str(w.closeDate).trim());
      if (all || key === 'au') auNoteRow.hidden = !w.au;
      if (all || key === 'sub.progress') {
        const pr = w['sub.progress'];
        gotRow.hidden = pr.stage !== 'received';
        // 选了进度的任何一种：就是复核过了（旧版推断的那一句不再说）
        if (!all) w.check = w.check.filter(k => k !== 'paid');
        // 以前只记了「还没到账」、没记达标没有的：照实说，不改就原样留着
        const legacyNo = !pr.changed && !pr.hadMet && pr.paid === 'no' && pr.stage === 'unknown';
        paidHelp.textContent = w.check.includes('paid') ? t('edit.paidGuess') : legacyNo ? t('edit.stageLegacy') : t('edit.paidHelp');
      }
      if (all || ['product', 'business', 'au', 'openDate', 'count524'].includes(/** @type {string} */ (key))) {
        // 计不计入 5/24 选「自动」时写按卡种算出来是什么
        const s = status524({ ...cardInput(w), count524: null }, ctx.today());
        c524Help.textContent = t(s.kind === 'business' ? 'edit.c524AutoNo' : 'edit.c524AutoYes');
      }
      // 写了奖励才露出别的几项；露出来以后不再收起（清空奖励时别的格子不跳走）
      // 以前的条件原文里还有要求、地址要焦点给「要求」的：也露出来（不然那一格藏着）
      if (all) subMore.hidden = !anySub() && !legacy && query.focus !== 'req'; else if (subMore.hidden && anySub()) subMore.hidden = false;
      if (all || key === 'openDate') {
        const md = monthDayOf(w.openDate);
        annivIn.placeholder = md || 'MM-DD';
        // 「10-20」不要在「-」后面折行（U+2060 word joiner：看不见，不让在这里断开）
        annivHelp.textContent = md ? t('edit.annivHelp', { mmdd: md.replace('-', '-\u2060') }) : t('edit.annivHelpNone');
      }
      if (all || ['openDate', 'sub.n', 'sub.unit', 'sub.basis'].includes(/** @type {string} */ (key))) {
        // 截止日期空着时按开卡日期 + 几个月 / 几天估（core/cards.js 的 deadlineOf），写出来是哪天；起算日不是开卡日的不估
        const days = w['sub.unit'] === 'days';
        const n = readNumber(w['sub.n'], days ? { min: 1, max: 3650, int: true } : { min: 1, max: 120, int: true });
        const d = n != null ? deadlineOf({ months: days ? null : n, days: days ? n : null, basis: w['sub.basis'] ? 'unclear' : '' }, str(w.openDate).trim()) : { by: '', kind: '' };
        byHelp.textContent = d.kind === 'est' ? t(days ? 'edit.sub.byAutoDays' : 'edit.sub.byAuto', { n, date: fmtDate(d.by, lang) })
          : d.kind === 'ask' ? t(/** @type {any} */ (d).need === 'openDate' ? 'edit.sub.byNeedOpen' : 'edit.sub.byAsk') : t('edit.sub.byHelp');
      }
    });

    // 常用的在前：资料库的卡、尾号、状态和日期、开卡奖励、笔记、提醒；不常用的收进「更多设置」。
    // 以前改得和资料库不一样就展开（导入时照资料库写下的年费、卡种，写的发卡行认得出就是资料库那一家、名字就是这张卡的叫法，都不算改过：
    // Notion 导入的卡几乎都写着发卡行，不然每张都展开，等于没收）
    const cardBox = card(nameRow, issuerRow, endingRow);
    const rec0 = isNew ? null : liveCard(ctx.state, id);
    const p0 = rec0 && rec0.product ? product(rec0.product) : null;
    const changed = !!rec0 && (rec0.count524 != null || rec0.au || !!str(rec0.anniv) || rec0.boost > 0
      || (!!p0 && ((rec0.fee != null && rec0.fee !== productFee(p0)) || (rec0.business != null && rec0.business !== (p0.kind === 'business'))
        || !!str(rec0.bankMode) || (!!str(rec0.issuer) && !issuerFollows(rec0)) || (!!str(rec0.name) && !namesProduct(rec0.name, rec0.issuer, rec0.product)))));
    // 里面几格的字段键：接着草稿改时，草稿里改过其中哪一格就展开（名字、发卡行、年费、卡种只在选了资料库的卡时收在里面）
    const moreKeys = () => ['bankMode', 'count524', 'au', 'auNote', 'anniv', 'boost', ...(prod() ? ['name', 'issuer', 'fee', 'business'] : [])];
    const moreBox = form.more(t('edit.more'), [bankRow, feeRow, kindRow, c524Row, auRow, auNoteRow, annivRow, boostRow], changed, moreKeys);
    const moreCard = /** @type {any} */ (moreBox).children[1];
    // 选了资料库的卡：名字、发卡行、年费、卡种空着就跟着资料库，收进「更多设置」；自己填的卡（没有资料库的卡）没有资料可跟，这几格留在上面。
    // 只是挪位置，写着的值不动
    let at = '';
    form.live((/** @type {string | null} */ key) => {
      if (key !== null && key !== 'product') return;
      const where = prod() ? 'more' : 'card';
      if (where === at) return;
      at = where;
      const to = where === 'more' ? moreCard : cardBox;
      to.insertBefore(issuerRow, to.children[0] || null);
      to.insertBefore(nameRow, issuerRow);
      if (where === 'more') { moreCard.insertBefore(feeRow, c524Row); moreCard.insertBefore(kindRow, c524Row); } else cardBox.append(feeRow, kindRow);
    });
    return [
      sec(t('edit.sec.product'), prodH, h('div.group.ed-prod-group', null, prodBtn), prodHelp),
      sec(t('edit.sec.card'), '', cardBox),
      sec(t('edit.sec.status'), '', card(statusRow, pair(openRow, closeRow))),
      sec(t('edit.sec.sub'), '', card(offerRow, subMore)),
      sec(t('edit.sec.notes'), notesH, card(notesIn)),
      sec(t('edit.sec.reminders'), remH, card(rem, remErr), h('p.group-foot', null, t('edit.rem.help'))),
      moreBox,
    ];
  }

  const handle = editPage(main, ctx, {
    title: t(isNew ? 'edit.newCard' : 'edit.editCard'),
    draftKey: DRAFT_PREFIX + (isNew ? 'new' : id),
    isNew, id, storage: deps.storage,
    backTo: isNew ? '/cards' : path(/** @type {string} */ (id)),
    current,
    fix: (raw) => {
      const fixed = fixWorking(raw, blank(), SPECIAL);
      // 升级前留下的草稿（只有到账没有、没有进度）：照原来的到账没有接着改，不丢
      if (fixed && isObj(raw) && !isObj(raw['sub.progress'])) {
        const paid = raw['sub.paid'] === 'yes' || raw['sub.paid'] === 'no' ? raw['sub.paid'] : '';
        const had = rec ? hasSub(rec) : false;
        fixed['sub.progress'] = { stage: had || paid ? stageOf({ paid }, Array.isArray(raw.check) ? raw.check : []) : '', paid, met: '', hadMet: false, changed: false };
      }
      return fixed;
    },
    build,
    // 新写的开卡奖励要选进度（原来有奖励的照原来的，不要求重选）
    validate: (w) => {
      const err = validateCard(cardInput(w));
      const has = !!str(w['sub.offer']).trim() || !!str(w['sub.spend']).trim();
      if (stageRequired({ had: !!rec && hasSub(rec), has, stage: w['sub.progress'].stage })) err['sub.progress'] = 'edit.err.stage';
      return err;
    },
    beforeSave: (input) => (rec && liveCard(ctx.state, id) && str(liveCard(ctx.state, id).product) && input.product !== liveCard(ctx.state, id).product
      ? askChange(liveCard(ctx.state, id), input) : Promise.resolve(input)),
    save: (s, w, target, now) => saveCard(s, { ...cardInput(w), id: target || '' }, now),
    saved: (saved, { created }) => { if (created) ctx.navigate(path(saved.id), { replace: true }); else ctx.back(path(saved.id)); },
    gone: () => { ctx.navigate('/cards', { replace: true }); ctx.toast(t('edit.cardGone')); },
    goneQ: t('edit.goneCardQ'),
    remove: rec ? { label: t('edit.delCard'), title: t('edit.delQ', { name }), message: t('edit.delMsg'), undoLabel: t('edit.deleted', { name }),
      collection: 'cards', id, to: '/cards' } : null,
    start(form) {
      if (!isNew) { focusAsked(form, query.focus, { notes: 'ed-notes', req: 'ed-sub-req' }); return; }
      if (form.resumed) return;
      // 新建：先选是哪张卡（没有 ?product=）；选好了的直接填尾号
      if (preset) form.focusFid('ed-ending'); else choose(form, true);
    },
  });
  return { ...handle, cleanup() { unmounted = true; handle.cleanup(); } };
}
