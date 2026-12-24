// 具体商家优惠由用户照自己的条款逐项记录；领取、使用和返还分开，不把一段说明当成已激活的一组优惠。
import { h } from './dom.js';
import { field, showErr, discardGuard } from './form.js';
import { t } from '../i18n.js';
import { cardShort, endingText } from '../core/cards.js';
import { dayText } from './usageSheet.js';
import { OFFER_PROGRAMS, merchantOffersOf, readMerchantOffer, addMerchantOffer, updateMerchantOffer, removeMerchantOffer, offerUrl } from '../core/personalOffers.js';

export const OFFER_LINKS = Object.freeze({
  amex: 'https://www.americanexpress.com/en-us/benefits/offers/',
  venue: 'https://www.americanexpress.com/en-us/benefits/membership/experiences/venues/concessions-enrollment/',
  venueList: 'https://go.amex/venue-concessions-us',
});
const sourceName = source => t('mo.source.' + (OFFER_PROGRAMS.includes(source) ? source : 'other'));
const cardLabel = c => [cardShort(c) || t('card.untitled'), c.ending ? endingText(c.ending) : ''].filter(Boolean).join(' ');
const link = (url, name, aria = name) => h('a.btn.small.ghost', { href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': aria }, name);
/** @param {'venue'|'amex'} kind */
export function publicOfferLinks(kind) {
  return h('div.ent-actions.mo-links', null, kind === 'venue'
    ? [link(OFFER_LINKS.venue, t('mo.venueEnroll')), link(OFFER_LINKS.venueList, t('mo.venueList'))]
    : link(OFFER_LINKS.amex, t('mo.officialOffers')));
}

/** 表单只建一次；同步来的其他字段不被尚未修改的控件覆盖。 @param {any} ctx @param {any[]} cards @param {any} [opts] */
export function openMerchantOffer(ctx, cards, opts = {}) {
  const editing = !!opts.key, progress = opts.mode === 'progress';
  const choices = editing ? cards : cards.filter(c => !c.deleted && c.status !== 'closed');
  if (!choices.length) { ctx.toast(t('mo.noCard')); return null; }
  const initialCard = choices.length === 1 ? choices[0].id : '';
  const old = editing ? merchantOffersOf(choices[0]).find(x => x.key === opts.key) : null;
  if (editing && !old) { ctx.toast(t('mo.gone')); return null; }
  const original = old || {merchant:'', requirement:'', reward:'', expires:'', from:'', limit:null, url:'', note:'', source:opts.source || 'other', enrolled:false, uses:0, waiting:false, received:'', done:false};
  const rows = {}, inputs = {}, baseline = {}, keys = [];
  const textInput = (key, label, max, type = 'text') => {
    const input = h(type === 'textarea' ? 'textarea.f-in' : 'input.f-in', { type: type === 'textarea' ? null : type, value: original[key] == null ? '' : String(original[key]), maxlength: max, dataset: {fid:'mo-' + key} });
    if (key === 'uses' || key === 'limit') input.inputMode = 'numeric';
    inputs[key] = input; keys.push(key); baseline[key] = input.value;
    rows[key] = field(t('mo.' + label), input);
    input.addEventListener('input', () => showErr(rows[key], null));
    return rows[key];
  };
  const checkInput = (key, label) => {
    const input = h('input', {type:'checkbox', checked:!!original[key], dataset:{fid:'mo-' + key}});
    inputs[key] = input; keys.push(key); baseline[key] = !!input.checked;
    return h('div.f-row.ed-check-row', null, h('label.ed-check', null, input, h('span', null, t('mo.' + label))));
  };
  let sh, off = () => {}, saved = false, closed = false, deleting = false;
  const cardInput = h('select.f-in', {dataset:{fid:'mo-card'}, onchange:() => { showErr(rows.card, null); if (inputs.enrolled) inputs.enrolled.checked = false; opts.trackSheet?.(sh, cardInput.value || null); }},
    h('option', {value:''}, t('mo.chooseCard')), choices.map(c => h('option', {value:c.id}, cardLabel(c))));
  cardInput.value = initialCard;
  rows.card = field(t('mo.card'), cardInput);
  const fields = [h('p.mo-help', null, t(progress ? 'mo.progressHelp' : 'mo.formHelp'))];
  if (!editing && choices.length > 1) fields.push(rows.card);
  else fields.push(h('p.ent-note.mo-card-name', null, cardLabel(choices[0])));
  if (progress) {
    fields.push(h('div.mo-summary', null, h('p.mo-terms', null,h('strong',null,original.merchant)),h('p.mo-terms',null,t('mo.rewardLine',{value:original.reward}))));
    fields.push(textInput('uses','uses',4), checkInput('waiting','waiting'), textInput('received','received',500), checkInput('done','done'));
  } else {
    fields.push(textInput('merchant','merchant',120), textInput('requirement','requirement',1000,'textarea'), textInput('reward','reward',1000,'textarea'), textInput('expires','expires',10,'date'), checkInput('enrolled','enrolled'));
    const source = h('select.f-in', {dataset:{fid:'mo-source'}}, OFFER_PROGRAMS.map(k => h('option', {value:k},sourceName(k))));
    source.value = OFFER_PROGRAMS.includes(original.source) ? original.source : 'other';
    inputs.source = source; keys.push('source'); baseline.source = source.value;
    const more = [textInput('limit','limit',4), textInput('from','from',10,'date'), field(t('mo.source'),source), textInput('url','url',2000,'url'), textInput('note','note',2000,'textarea')];
    fields.push(h('details.mo-more', {open:editing && [original.limit,original.from,original.url,original.note].some(Boolean) || null}, h('summary', null,t('mo.more')), h('div.form', null,more)));
  }
  const values = () => Object.fromEntries(keys.map(k => [k, typeof baseline[k] === 'boolean' ? !!inputs[k].checked : inputs[k].value]));
  const dirty = () => !saved && (JSON.stringify(values()) !== JSON.stringify(baseline) || cardInput.value !== initialCard);
  const save = () => {
    if (closed) return;
    const id = cardInput.value || initialCard;
    if (!id) { showErr(rows.card,'mo.err.card'); cardInput.focus(); return; }
    const c = ctx.state.data.cards[id], current = editing && c ? merchantOffersOf(c).find(x=>x.key===opts.key) : original;
    if (!c || c.deleted || !current || !editing && c.status === 'closed') { sh.close(); ctx.toast(t('mo.gone')); return; }
    const raw = values(), patch = editing ? Object.fromEntries(Object.entries(raw).filter(([k,v]) => v !== baseline[k])) : raw;
    const parsed = readMerchantOffer({...current,...patch});
    for (const row of Object.values(rows)) showErr(row,null);
    if (parsed.error) { const row = rows[parsed.field] || rows.limit || rows.uses || rows.merchant; showErr(row,parsed.error); row.control.focus(); return; }
    let key;
    ctx.mutate(s => {
      if (editing) { const out = updateMerchantOffer(s,id,opts.key,patch); key = out?.key; return out; }
      key = addMerchantOffer(s,id,{...original,...raw}); return key;
    }, {undoLabel:t(editing?'mo.saved':'mo.added')});
    if (!key) { ctx.toast(t('mo.gone')); return; }
    saved = true; sh.close();
  };
  const foot = [h('button.btn', {type:'button',onclick:()=>sh.close()},t('common.cancel')), h('button.btn.primary',{type:'button',dataset:{fid:'mo-save'},onclick:save},t('common.save'))];
  if (editing && !progress) foot.unshift(h('button.btn.danger',{type:'button',dataset:{fid:'mo-delete'},onclick:async()=>{
    if (!(await ctx.confirm({title:t('mo.deleteQ',{name:old.merchant}),message:t('mo.deleteHelp'),confirmLabel:t('common.delete'),danger:true}))) return;
    if (closed) return;
    deleting = true;
    const removed = ctx.mutate(s=>removeMerchantOffer(s,choices[0].id,opts.key),{undoLabel:t('mo.deleted')});
    if (removed) {saved=true;sh.close();} else {deleting=false;ctx.toast(t('mo.gone'));}
  }},t('common.delete')));
  sh=ctx.sheet(h('div.form.mo-form',null,fields),{title:t(progress?'mo.progressTitle':editing?'mo.edit':'mo.add'),foot,
    beforeClose:discardGuard(ctx,dirty,()=>sh),onClose:()=>{closed=true;off();opts.sheetClosed?.(sh);setTimeout(()=>{if(typeof document!=='undefined')opts.focus?.();},0);}});
  opts.trackSheet?.(sh,initialCard || null);
  if (typeof ctx.onChange === 'function') off=ctx.onChange(()=>{
    if (closed || deleting) return;
    const id=cardInput.value || initialCard,c=id && ctx.state.data.cards[id];
    if (id && (!c || c.deleted || !editing && c.status==='closed' || editing && !merchantOffersOf(c).some(x=>x.key===opts.key))) {sh.close();ctx.toast(t('mo.gone'));}
  }) || (()=>{});
  (choices.length>1&&!editing?cardInput:inputs[progress?'uses':'merchant']).focus();
  return sh;
}

/** 同一条优惠在两页引用同一个 key；金额与条件保留原话，读屏不假装它是一笔可花余额。 */
export function merchantOfferRow(ctx, r, hooks = {}) {
  const x=r.offer,s=r.offerStatus,lang=ctx.lang(),day=ctx.today();
  const f='offer-'+r.card.id+'-'+x.key;
  const focus=()=>hooks.focus?.(f);
  const named=label=>[label,x.merchant,x.reward,cardLabel(r.card),x.expires?dayText(x.expires,lang,day):''].filter(Boolean).join(' · ');
  const open=mode=>openMerchantOffer(ctx,[ctx.state.data.cards[r.card.id]],{key:x.key,mode,source:x.source,trackSheet:hooks.trackSheet,sheetClosed:hooks.sheetClosed,focus});
  const status=x.done?'mo.completed':s.closed?'mo.closed':s.future?'mo.future':s.expired?'mo.expired':!x.enrolled?'mo.notEnrolled':s.exhausted?'mo.exhausted':'mo.ready';
  const lines=[h('p.ben-detail.mo-terms',null,t('mo.requirementLine',{value:x.requirement})),h('p.ben-detail.mo-terms',null,t('mo.rewardLine',{value:x.reward})),
    h('p.ben-detail',null,x.limit==null?t('mo.usesOpen',{n:x.uses}):t('mo.usesOf',{n:x.uses,max:x.limit})),
    h('p.ben-detail',null,x.expires?t('mo.expiresOn',{date:dayText(x.expires,lang,day)}):t('mo.noExpiry')),
    x.from?h('p.ben-detail',null,t('mo.startsOn',{date:dayText(x.from,lang,day)})):null,
    x.waiting?h('p.ent-pending',null,t('mo.waiting')):null,x.received?h('p.ben-detail.mo-terms',null,t('mo.receivedLine',{value:x.received})):null,
    x.note?h('p.ben-detail.mo-terms',null,x.note):null];
  const toggle=()=>{ctx.mutate(state=>updateMerchantOffer(state,r.card.id,x.key,{enrolled:!x.enrolled}),{undoLabel:t('mo.saved')});setTimeout(focus,0);};
  return h('li.ent-item.mo-item',null,h('div.group-row',null,h('div.rec-main',null,
    h('button.link-btn.mo-title',{type:'button',dataset:{fid:f},'aria-label':named(t('mo.edit')),onclick:()=>open('definition')},x.merchant),
    h('span.tag',null,t(status)),r.card.au?h('span.ben-role',null,t('ben.roleAU')):null,h('p.rec-sub',null,sourceName(x.source), ' · ', cardLabel(r.card)),lines)),
    h('div.ent-actions',null,
      !s.closed&&!x.done&&!s.expired&&!s.future?h('button.btn.small.ghost',{type:'button',dataset:{fid:f+'-enroll'},'aria-label':named(t(x.enrolled?'mo.undoEnroll':'mo.enrollOne')),onclick:toggle},t(x.enrolled?'mo.undoEnroll':'mo.enrollOne')):null,
      h('button.btn.small',{type:'button',dataset:{fid:f+'-progress'},'aria-label':named(t('mo.progressTitle')),onclick:()=>open('progress')},t('mo.progressTitle')),
      h('button.btn.small.ghost',{type:'button',dataset:{fid:f+'-edit'},'aria-label':named(t('common.edit')),onclick:()=>open('definition')},t('common.edit')),
      offerUrl(x.url)?link(offerUrl(x.url),t('mo.termsLink'),named(t('mo.termsLink'))):null));
}
