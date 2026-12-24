// 券的面板（README「券」）：资料库写着 voucher: true 的福利（免费房晚、同伴票、休息室通行证）和自己加的「一张张记」的福利，点了打开这个，
// 不是记一笔的面板（ui/usageSheet.js 的 openUsage 看到是券就转到这里）。openVouchers(ctx, cardId, key) → { close, refresh }。
// 上面：哪张卡、大字「可用 N 张」、这一期预计发几张 / 记了收到几张（开卡那一年、还没开始的写为什么没有）。
// 表单「收到一张」：签发日期（默认今天）、到期日（照券上写的，不按周年日推算；不知道就空着、不提醒）、规格和限制、备注，底部「记下这张券」。
// 下面：能用的（到期早的在前，「用掉了」记今天用的；点一张就地展开改签发日、到期日、规格、用的日期、备注；✕ 删）、
// 收着的「用过的、过期的」、「以前按张数记的」（以前的 usage：一笔笔「补成券」，用的日期默认是那一笔的，签发日、到期日自己填或空着；不是券的能删）、
// 说明、「不追踪这一项」/「重新追踪」/「删除这个自定义福利」。改了没存的，关面板、改另一张之前先问「放弃没保存的修改？」。
// 跟着数据变（同步来的、撤销）、卡或这一项没了就关掉说一声，和记一笔的面板一样。
import { h, icon } from './dom.js';
import { t } from '../i18n.js';
import { field, showErr, onEnter, discardGuard, closeThen, askDiscard } from './form.js';
import { cardFaceEl } from './cardTile.js';
import { benefitName, dayText, rangeText, amountText } from './usageSheet.js';
import { liveCard, cardName, endingText } from '../core/cards.js';
import { benefitDefs, usesOf, removeUse, setHidden, removeExtra } from '../core/benefits.js';
import { vouchersOf, voucherState, voucherDaysLeft, voucherPeriod, validateVoucher, addVoucher, updateVoucher, useVoucher, removeVoucher, convertUse } from '../core/vouchers.js';
import { anchorOf, ANCHORED, estimatedReset } from '../core/periods.js';
import { text } from '../core/catalog.js';
import { own, str } from '../core/util.js';
import { isDay, fmtDate, todayDay } from '../core/days.js';

/** 错误键 → 是哪个框的 */
const ERR_FIELD = { 'vch.err.issued': 'issued', 'vch.err.expires': 'expires', 'vch.err.order': 'expires', 'vch.err.used': 'used', 'vch.err.usedEarly': 'used' };

/**
 * 打开券的面板。opts.onClose：面板关了以后调。卡不在了、这一项福利没了 → 说一声，返回 null
 * @param {any} ctx @param {string} cardId @param {string} key @param {{ onClose?: (() => void) | null }} [opts]
 * @returns {{ close: () => void, refresh: () => void } | null}
 */
export function openVouchers(ctx, cardId, key, { onClose = null } = {}) {
  const lang = ctx.lang();
  const todayOf = () => (typeof ctx.today === 'function' ? ctx.today() : todayDay());
  let today = todayOf();
  const find = () => {
    const card = liveCard(ctx.state, cardId);
    if (!card) return null;
    const shown = benefitDefs(card).find(d => d.key === key);
    const def = shown || benefitDefs(card, { hidden: true }).find(d => d.key === key);
    return def ? { card, def, hidden: !shown } : null;
  };
  const goneKey = () => (liveCard(ctx.state, cardId) ? 'ben.gone' : 'ben.cardGone');
  let cur = find();
  if (!cur) { ctx.toast(t(goneKey())); return null; }
  let per = voucherPeriod(ctx.state, cur.card, cur.def, today);
  let name = benefitName(per.status.version || cur.def.versions[cur.def.versions.length - 1], lang);
  /** 一张券读屏怎么叫：「2027年1月15日到期的免费房晚」 @param {any} v */
  const what = v => (isDay(v.expires) ? `${t('vch.expiresOn', { date: dayText(v.expires, lang, today) })} ${name}` : name);

  // ---------- 收到一张（只建一次） ----------
  /**
   * 一组日期 / 规格 / 备注框（收到一张、改一张、补成券共用）：返回 { el: 几行, rows, get(), dirty() }
   * @param {{ issued?: string, expires?: string, spec?: string, note?: string, used?: string }} start @param {string} pre data-fid 前缀
   * @param {{ used?: boolean, onEnter: () => void }} o
   */
  function fieldsFor(start, pre, o) {
    /** @type {Record<string, any>} */
    const rows = {};
    // type 写在 value 前面：先是日期框再放日子（反过来的话有的浏览器先当成文字框，再换成日期框时把值清掉）
    const inp = (/** @type {string} */ k, /** @type {Record<string, any>} */ attrs) => h('input.f-in', { ...attrs, value: start[k] || '', dataset: { fid: pre + k }, oninput: () => showErr(rows[k], null) });
    const dateAttrs = { type: 'date', min: '1900-01-01', max: '2999-12-31', class: 'us-date' };
    const issued = inp('issued', { ...dateAttrs, onchange: () => showErr(rows.issued, null) });
    const expires = inp('expires', { ...dateAttrs, onchange: () => showErr(rows.expires, null) });
    const used = o.used ? inp('used', { ...dateAttrs, onchange: () => showErr(rows.used, null) }) : null;
    const spec = inp('spec', { type: 'text', maxlength: 200, placeholder: t('vch.specPh'), autocomplete: 'off', enterkeyhint: 'done', onkeydown: onEnter(o.onEnter) });
    const note = inp('note', { type: 'text', maxlength: 500, placeholder: t('ben.notePh'), autocomplete: 'off', enterkeyhint: 'done', onkeydown: onEnter(o.onEnter) });
    rows.issued = field(t('vch.issued'), issued);
    rows.expires = field(t('vch.expires'), expires, { help: t('vch.expiresHelp') });
    if (used) rows.used = field(t('vch.used'), used, { help: t('vch.usedHelp') });
    rows.spec = field(t('vch.spec'), spec);
    rows.note = field(t('ben.note'), note);
    const inputs = { issued, expires, used, spec, note };
    const get = () => ({ issued: issued.value, expires: expires.value, spec: spec.value.trim(), note: note.value.trim(), ...(used ? { used: used.value } : {}) });
    const dirty = () => Object.entries(inputs).some(([k, el]) => el && (k === 'spec' || k === 'note' ? el.value.trim() : el.value) !== (start[k] || ''));
    /** 有错标在那一格下面、焦点给它 @param {string} err */
    const fail = err => { const row = rows[own(ERR_FIELD, err) || 'issued']; showErr(row, err); row.control.focus(); };
    return { els: [rows.issued, rows.expires, rows.used, rows.spec, rows.note].filter(Boolean), rows, get, dirty, fail, first: issued };
  }
  // 「收到一张」的签发日默认今天；一次性的、开卡奖励发的、消费达标得的券多半是以前发的、不知道哪天：空着，不替用户编一个日子
  const earned = () => { const x = (cur.card.extra || []).find((/** @type {any} */ e) => e.key === key); return !!x && (x.source === 'sub' || !!x.goalRule); };
  const freshStart = () => ({ issued: (per.status.version && per.status.version.period === 'once') || earned() ? '' : today });
  let addStart = freshStart();
  let form = fieldsFor(addStart, 'vf-', { onEnter: () => add() });
  const formBox = h('div.form.us-form', null, form.els);
  const addBtn = h('button.btn.primary.us-add', { type: 'button', dataset: { fid: 'vf-add' }, onclick: () => add() }, t('vch.add'));

  // ---------- 改一张 / 补成券（一次只开一个，就地展开在那一行里） ----------
  /** @type {{ id: string, kind: 'edit' | 'convert', el: any, f: ReturnType<typeof fieldsFor> } | null} */
  let editor = null;
  const editDirty = () => !!editor && editor.f.dirty();
  const dirty = () => form.dirty() || editDirty();
  /** @param {any} rec @param {'edit' | 'convert'} kind */
  async function startEdit(rec, kind) {
    if (editor && editor.id === rec.id) return;
    if (editDirty() && !(await askDiscard(ctx))) return;
    if (!open) return;
    const start = kind === 'edit'
      ? { issued: isDay(rec.issued) ? rec.issued : '', expires: isDay(rec.expires) ? rec.expires : '', used: isDay(rec.used) ? rec.used : '', spec: str(rec.spec), note: str(rec.note) }
      : { issued: '', expires: '', used: isDay(rec.date) ? rec.date : '', spec: '', note: str(rec.note) };
    const f = fieldsFor(start, 've-', { used: true, onEnter: () => saveEdit() });
    const el = h('div.us-edit', null, h('div.form', null, f.els), h('div.us-edit-acts', null,
      h('button.btn.small', { type: 'button', dataset: { fid: 've-cancel' }, onclick: () => stopEdit(true) }, t('common.cancel')),
      h('button.btn.small.primary', { type: 'button', dataset: { fid: 've-save' }, onclick: () => saveEdit() }, t(kind === 'edit' ? 'common.save' : 'vch.convert'))));
    editor = { id: rec.id, kind, el, f };
    drawLists();
    f.first.focus({ preventScroll: true });
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }
  /** @param {boolean} focus 焦点回到那一行 */
  function stopEdit(focus) {
    const id = editor ? editor.id : '';
    editor = null;
    drawLists();
    if (focus && id) focusFid('vr-' + id) || focusFid('vl-' + id);
  }
  function saveEdit() {
    if (!editor || !open) return;
    const ed = editor;
    const input = ed.f.get();
    const err = validateVoucher(input);
    if (err) { ed.f.fail(err); return; }
    if (!find()) { refresh(); return; }
    editor = null;
    const before = seen;
    if (ed.kind === 'edit') {
      if (!ed.f.dirty()) { drawLists(); focusFid('vr-' + ed.id); return; }
      ctx.mutate(s => updateVoucher(s, ed.id, input, Date.now()), { undoLabel: t('vch.edited') });
    } else {
      const u = own(own(ctx.state.data, 'usage'), ed.id);
      const n = Math.max(1, Math.round(Number(u && u.amount) || 1));
      ctx.mutate(s => convertUse(s, ed.id, input, Date.now()), { undoLabel: t('vch.converted', { n }) });
    }
    if (seen === before) changed();
    focusFid('vr-' + ed.id) || addBtn.focus({ preventScroll: true });
  }

  // ---------- 跟着数据重画的几块 ----------
  const head = h('div.us-head');
  const openBox = h('section.us-uses.vc-open');
  let pastOpen = false;
  const pastBox = h('section.us-hist.vc-past');
  const legacyBox = h('section.us-strays.vc-legacy');
  const aboutBox = h('section.us-about');
  const actsBox = h('div.sheet-actions.us-actions');
  const body = h('div.us.vc', null, head, formBox, openBox, pastBox, legacyBox, aboutBox, actsBox);

  function drawHead() {
    const { card } = cur;
    const cname = cardName(card) || t('card.untitled');
    const end = card.ending ? endingText(card.ending) : '';
    const n = vouchersOf(ctx.state, card.id, key, today).filter(v => voucherState(v, today) === 'open').length;
    const st = per.status;
    const when = [];
    if (st.state === 'ok' && st.win) {
      // 一次性的（开卡奖励发的券、自己加的一次性的）没有「这一期」：只说共几张、记了几张
      when.push(st.version && st.version.period === 'once' ? t('vch.onceTotal', { n: per.expected, got: per.received })
        : t('vch.period', { range: rangeText(st.win, lang, today), n: per.expected, got: per.received }));
      if (per.missing > 0) when.push(t('vch.periodMissing', { n: per.missing }));
    } else if (st.state === 'firstYear') when.push(st.resets ? t('ben.firstYear', { date: dayText(st.resets, lang, today) }) : t('ben.notYet'));
    else if (st.state === 'needAnchor') when.push(t('ben.needAnchor'));
    else if (st.state === 'ended') when.push(st.ends ? t('ben.endedOn', { date: dayText(st.ends, lang, today) }) : t('ben.ended'));
    else if (st.state === 'notYet') when.push(st.starts && st.starts > '1900-01-01' ? t('ben.startsOn', { date: dayText(st.starts, lang, today) }) : t('ben.notYet'));
    head.replaceChildren(...[
      h('div.us-card', null, cardFaceEl(card, { size: 'mini' }), h('span.us-card-name', null, cname, end ? [' ', h('span.us-card-end.num', null, end)] : null)),
      h('div.us-sum', null,
        h('div.us-sum-top', null, h('span.us-used.num', null, n ? t('vch.left', { n }) : t('vch.leftNone'))),
        when.map(x => h('p.us-when', null, x))),
      card.status === 'closed' ? h('p.us-closed', null, t('ben.closedCard')) : null,
    ].filter(Boolean));
  }
  /**
   * 一张券：整行是按钮（点了就地展开改），右边「用掉了」（能用的才有）和 ✕
   * @param {any} v @param {any} next 删掉以后焦点给谁 @param {string} fallback
   */
  function voucherRow(v, next, fallback) {
    if (editor && editor.id === v.id) return h('li.group-row.us-use.us-editing', { dataset: { id: v.id } }, editor.el);
    const state = voucherState(v, today), left = voucherDaysLeft(v, today);
    const top = state === 'used' ? t('vch.usedOn', { date: dayText(v.used, lang, today) })
      : state === 'expired' ? t('vch.expiredOn', { date: dayText(v.expires, lang, today) })
        : isDay(v.expires) ? t('vch.expiresIn', { date: dayText(v.expires, lang, today), n: left }) : t('vch.noExpiry');
    const sub = [isDay(v.issued) ? t('vch.issuedOn', { date: dayText(v.issued, lang, today) }) : '', str(v.spec)].filter(Boolean).join(' · ');
    const w = what(v);
    return h('li.group-row.us-use.vc-row' + (state === 'open' ? '' : '.done'), { dataset: { id: v.id } },
      h('button.us-use-btn', { type: 'button', 'aria-label': t('vch.editName', { what: w }), dataset: { fid: 'vr-' + v.id }, onclick: () => startEdit(v, 'edit') },
        h('span.us-use-main', null, h('span.us-use-date.vc-when' + (left != null && left <= 31 ? '.soon' : ''), null, top),
          sub ? h('span.us-use-note', null, sub) : null, v.note ? h('span.us-use-note', null, v.note) : null)),
      state === 'open' ? h('button.btn.small.vc-use', { type: 'button', 'aria-label': t('vch.useName', { what: w }), dataset: { fid: 'vu-' + v.id }, onclick: () => use(v) }, t('vch.use')) : null,
      h('button.icon-btn.us-del', { type: 'button', 'aria-label': t('vch.removeName', { what: w }), dataset: { fid: 'vd-' + v.id },
        onclick: () => drop(v, next ? 'vd-' + next.id : fallback) }, icon('x')));
  }
  /** 以前按张数记的一笔：「补成券」和 ✕ @param {any} u @param {any} next @param {string} fallback */
  function legacyRow(u, next, fallback) {
    if (editor && editor.id === u.id) return h('li.group-row.us-use.us-editing', { dataset: { id: u.id } }, editor.el);
    const date = isDay(u.date) ? dayText(u.date, lang, today) : str(u.date);
    const amt = amountText(Number(u.amount) || 0, 'count');
    return h('li.group-row.us-use', { dataset: { id: u.id } },
      h('span.us-use-main', null, h('span.us-use-date.num', null, date), u.note ? h('span.us-use-note', null, u.note) : null),
      h('span.us-use-amt.num', null, amt),
      h('button.btn.small.vc-convert', { type: 'button', 'aria-label': t('vch.convertName', { date, amount: amt }), dataset: { fid: 'vl-' + u.id }, onclick: () => startEdit(u, 'convert') }, t('vch.convert')),
      h('button.icon-btn.us-del', { type: 'button', 'aria-label': t('ben.removeUse', { date, amount: amt }), dataset: { fid: 'vx-' + u.id },
        onclick: () => dropUse(u, date, amt, next ? 'vx-' + next.id : fallback) }, icon('x')));
  }
  function drawLists() {
    if (editor) {
      const col = editor.kind === 'edit' ? 'vouchers' : 'usage';
      const r = own(own(ctx.state.data, col), editor.id);
      if (!r || r.deleted) editor = null;
    }
    const all = vouchersOf(ctx.state, cur.card.id, key, today);
    const live = all.filter(v => voucherState(v, today) === 'open'), past = all.filter(v => voucherState(v, today) !== 'open');
    const openTitle = t('vch.openH');
    openBox.replaceChildren(h('h3.group-h', null, openTitle), live.length
      ? h('ul.group.us-list', { 'aria-label': openTitle }, live.map((v, i) => voucherRow(v, live[i + 1] || live[i - 1] || null, 'vf-add')))
      : h('p.us-none', null, t('vch.openNone')));
    // 用过的、过期的：收着；正在改的那一张在里面就展开
    if (editor && past.some(v => v.id === /** @type {any} */ (editor).id)) pastOpen = true;
    pastBox.hidden = !past.length;
    const pastTitle = t('vch.pastH', { n: past.length });
    pastBox.replaceChildren(...(past.length ? [
      h('button.sec-toggle.us-hist-toggle', { type: 'button', 'aria-expanded': String(pastOpen), dataset: { fid: 'vc-past' }, onclick: () => togglePast() },
        icon('chev', { cls: 'sec-chev' }), h('span', null, pastTitle)),
      pastOpen ? h('ul.group.us-list', { 'aria-label': pastTitle }, past.map((v, i) => voucherRow(v, past[i + 1] || past[i - 1] || null, 'vc-past'))) : null,
    ].filter(Boolean) : []));
    const legacy = usesOf(ctx.state, cur.card.id, key);
    legacyBox.hidden = !legacy.length;
    const legacyTitle = t('vch.legacyH', { n: legacy.length });
    legacyBox.replaceChildren(...(legacy.length ? [h('h3.group-h', null, legacyTitle),
      h('ul.group.us-list', { 'aria-label': legacyTitle }, legacy.map((u, i) => legacyRow(u, legacy[i + 1] || legacy[i - 1] || null, 'vf-add'))),
      h('p.group-foot', null, t('vch.legacyHelp'))] : []));
  }
  function togglePast() {
    const id = editor ? editor.id : '';
    const inside = !!id && vouchersOf(ctx.state, cur.card.id, key, today).some(v => v.id === id && voucherState(v, today) !== 'open');
    const close = () => { pastOpen = false; if (inside) editor = null; drawLists(); focusFid('vc-past'); };
    if (!pastOpen) { pastOpen = true; drawLists(); focusFid('vc-past'); return; }
    if (inside && editDirty()) { askDiscard(ctx).then(ok => { if (ok && open) close(); }); return; }
    close();
  }
  /** 说明：多久发一次（卡年的写周年日）、资料库的说明、要不要先登记 */
  function drawAbout() {
    const v = per.status.version;
    const period = v && v.period ? String(v.period) : '';
    const anchor = ANCHORED.includes(period) ? anchorOf(cur.card) : '';
    const bits = [
      period ? h('p', null, t('per.' + period + 'Long')) : null,
      anchor ? h('p', null, t(estimatedReset(period) ? 'ben.anchorStatement' : 'ben.anchor', { date: fmtDate('2000-' + anchor, lang, { year: false }) })) : null,
      v && text(v.note, lang).trim() ? h('p.us-note-text', null, text(v.note, lang).trim()) : null,
      v && v.enroll ? h('p.us-enroll', null, icon('alert'), h('span', null, t('ben.enroll'))) : null,
    ].filter(Boolean);
    aboutBox.hidden = !bits.length;
    aboutBox.replaceChildren(...(bits.length ? [h('h3.group-h', null, t('ben.aboutH')), h('div.us-about-box', null, bits)] : []));
  }
  function drawActs() {
    if (cur.def.source === 'extra') {
      actsBox.replaceChildren(h('button.btn.block.danger.us-drop', { type: 'button', dataset: { fid: 'us-drop' }, onclick: () => dropExtra() }, icon('trash'), t('ben.removeExtra')));
    } else if (cur.hidden) {
      actsBox.replaceChildren(h('button.btn.block.us-unhide', { type: 'button', dataset: { fid: 'us-unhide' }, onclick: () => unhide() }, icon('eye'), t('ben.unhide')));
    } else {
      actsBox.replaceChildren(
        h('button.btn.block.us-hide', { type: 'button', dataset: { fid: 'us-hide' }, onclick: closeThen(ctx, dirty, () => api, () => hide()) }, icon('eyeOff'), t('ben.hide')),
        h('p.f-help', null, t('ben.hideHelp')));
    }
  }
  function draw() {
    name = benefitName(per.status.version || cur.def.versions[cur.def.versions.length - 1], lang);
    drawHead(); drawLists(); drawAbout(); drawActs();
  }
  /** @param {string} fid */
  function focusFid(fid) {
    const el = body.querySelector(`[data-fid="${fid}"]`);
    if (el) el.focus({ preventScroll: true });
    return !!el;
  }

  // ---------- 改数据 ----------
  function add() {
    if (!open) return;
    if (!find()) { refresh(); return; }
    const input = form.get();
    const err = validateVoucher(input);
    if (err) { form.fail(err); return; }
    const before = seen;
    const rec = ctx.mutate(s => addVoucher(s, { card: cardId, benefit: key, ...input }, Date.now()), { undoLabel: t('vch.added', { name }) });
    if (!rec) { refresh(); return; }
    // 记好了：表单换成新的空的（签发日期照上面的默认），面板不关
    addStart = freshStart();
    form = fieldsFor(addStart, 'vf-', { onEnter: () => add() });
    formBox.replaceChildren(...form.els);
    if (seen === before) changed();
    addBtn.focus({ preventScroll: true });
  }
  /** @param {any} v */
  function use(v) {
    const before = seen;
    ctx.mutate(s => useVoucher(s, v.id, today, Date.now()), { undoLabel: t('vch.usedToast', { date: dayText(today, lang, today), name }) });
    if (seen === before) changed();
    focusFid('vr-' + v.id) || addBtn.focus({ preventScroll: true });
  }
  /** @param {any} v @param {string} nextFid */
  function drop(v, nextFid) {
    const before = seen;
    ctx.mutate(s => removeVoucher(s, v.id, Date.now()), { undoLabel: t('vch.removed', { name }) });
    if (seen === before) changed();
    focusFid(nextFid) || addBtn.focus({ preventScroll: true });
  }
  /** @param {any} u @param {string} date @param {string} amt @param {string} nextFid */
  function dropUse(u, date, amt, nextFid) {
    const before = seen;
    ctx.mutate(s => removeUse(s, u.id, Date.now()), { undoLabel: t('ben.removed', { date, amount: amt }) });
    if (seen === before) changed();
    focusFid(nextFid) || addBtn.focus({ preventScroll: true });
  }
  function hide() {
    ctx.mutate(s => setHidden(s, cardId, key, true, Date.now()), { undoLabel: t('ben.hidden', { name }) });
  }
  function unhide() {
    const before = seen;
    ctx.mutate(s => setHidden(s, cardId, key, false, Date.now()), { undoLabel: t('ben.unhidden', { name }) });
    if (seen === before) changed();
    focusFid('us-hide');
  }
  async function dropExtra() {
    const ok = await ctx.confirm({ title: t('ben.removeExtraQ', { name }), message: t('ben.removeExtraMsg'), confirmLabel: t('common.delete'), danger: true });
    if (!ok || !open) return;
    closeSheet();
    ctx.mutate(s => removeExtra(s, cardId, key, Date.now()), { undoLabel: t('ben.extraRemoved', { name }) });
  }

  // ---------- 面板、跟着数据变（和记一笔的面板一样） ----------
  let open = true, seen = 0;
  /** @type {(() => void) | null} */
  let off = null;
  /** @type {any} */
  let relisten = 0;
  function listen() {
    if (off) off();
    off = typeof ctx.on === 'function' ? ctx.on('change', () => { seen++; changed(); }) : null;
  }
  function stop() {
    open = false;
    clearTimeout(relisten);
    if (off) off();
    off = null;
  }
  function changed() {
    if (!open) return;
    refresh();
    // 打开面板的页面整页重画时挂在它 ctx 上的订阅会被取消：重画完再挂一次（见 ui/usageSheet.js）
    clearTimeout(relisten);
    relisten = setTimeout(() => { if (open) listen(); }, 0);
  }
  function refresh() {
    if (!open) return;
    const next = find();
    if (!next) { closeSheet(); ctx.toast(t(goneKey())); return; }
    cur = next;
    today = todayOf();
    per = voucherPeriod(ctx.state, cur.card, cur.def, today);
    const a = document.activeElement, fid = a && a.dataset && body.contains(a) ? a.dataset.fid : null;
    draw();
    s.setTitle(name);
    if (fid && !body.contains(document.activeElement)) focusFid(fid);
  }
  function closeSheet() {
    if (!open) return;
    stop();
    s.close();
  }
  const api = { close: closeSheet, refresh };

  draw();
  const s = ctx.sheet(body, {
    title: name, cls: 'us-sheet',
    foot: [addBtn],
    beforeClose: discardGuard(ctx, dirty, () => api),
    onClose: () => { stop(); if (onClose) onClose(); },
  });
  listen();
  // 焦点给「记下这张券」：不给日期框，iPhone 一打开就弹日期轮、挡住面板
  addBtn.focus();
  return api;
}
