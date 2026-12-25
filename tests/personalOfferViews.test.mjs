import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import * as state from '../src/core/state.js';
import {normalizeCard,normalizeVoucher,normalizeUsage} from '../src/core/store.js';
import {useCatalog} from '../src/core/catalog.js';
import {L,classifiedPerk} from '../src/data/l.js';
import {setOpt} from '../src/core/benefits.js';
import {addMerchantOffer,merchantOffersOf} from '../src/core/personalOffers.js';
import {cardEntitlements} from '../src/core/entitlements.js';
import * as cards from '../src/views/card.js';
import * as benefits from '../src/views/benefits.js';
import {openMerchantOffer} from '../src/ui/personalOffers.js';
import {setLang,t} from '../src/i18n.js';
import {Element,installDom,all} from './helpers/dom.mjs';
const nm=s=>L(s,s,s),DAY='2026-12-24';
const p={id:'t-offer',issuer:'example',name:'Example card',short:'Example',network:'visa',kind:'personal',fee:0,earn:[],benefits:[],sources:[],perks:[
 classifiedPerk('offers',nm('Add individual merchant offers'),{key:'amexOffers',offerProgram:'amex'}),
 classifiedPerk('offers',nm('Venue food and drink concessions offer; enroll'),{key:'venueOffer',manualOffer:true}),
]};
useCatalog([p]);after(()=>useCatalog());
const fid=(r,k)=>r.querySelector(`[data-fid="${k}"]`);
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setTimeout(r,0));};
function setup({lang='zh-Hans',seed=null,mode='all',productId=p.id}={}){
 const dom=installDom();setLang(lang);state.load({storage:null});state.setLocal({benefitsView:{filter:mode}});
 state.mutate(s=>{for(const id of ['c_a','c_b'])s.data.cards[id]=normalizeCard({id,product:productId,status:'active',ending:id==='c_a'?'2001':'2002',benefitSetup:{'perk:amexOffers':true}},id);if(seed)seed(s);});
 const env={...dom,sheets:[],toasts:[],confirms:[],answer:true,handle:null,main:null};const listeners=new Set();
 env.ctx={lang:()=>lang,today:()=>DAY,layout:()=> 'phone',get state(){return state.getState();},get local(){return state.getLocal();},setLocal:x=>state.setLocal(x),mutate:(f,o)=>state.mutate(f,o),
  toast:x=>env.toasts.push(x),confirm:async o=>{env.confirms.push(o);return env.answer;},navigate:()=>{},back:()=>{},backLabel:x=>x,
  onChange:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},on:(ev,fn)=>{listeners.add(fn);return()=>listeners.delete(fn);},
  sheet(content,opts={}){const el=new Element('dialog'),api={el,body:el,opts,title:opts.title,open:true,close(){if(!api.open)return;api.open=false;env.sheets=env.sheets.filter(x=>x!==api);opts.onClose?.();},tryClose(){if(!opts.beforeClose||opts.beforeClose()!==false)api.close();},setTitle:x=>{api.title=x;}};el.append(typeof content==='function'?content(api):content);if(opts.foot)el.append(...opts.foot);env.sheets.push(api);return api;}
 };
 const off=state.subscribe(()=>{for(const fn of [...listeners])fn();queueMicrotask(()=>env.handle?.onChange?.());});
 env.card=id=>{env.handle?.cleanup?.();env.main=new Element('section');env.handle=cards.render(env.main,{id,name:'card'},env.ctx);return env.main;};
 env.benefits=()=>{env.handle?.cleanup?.();env.main=new Element('section');env.handle=benefits.render(env.main,{name:'benefits'},env.ctx);return env.main;};
 env.sheet=()=>env.sheets.at(-1);env.done=()=>{env.handle?.cleanup?.();off();listeners.clear();dom.restore();setLang('zh-Hans');};return env;
}
async function type(el,v){el.value=v;await el.fire('input');}
async function fill(sh){await type(fid(sh.el,'mo-merchant'),'Example Outfitters');await type(fid(sh.el,'mo-requirement'),'One online purchase of $40');await type(fid(sh.el,'mo-reward'),'$8 back; up to twice');await type(fid(sh.el,'mo-expires'),'2027-03-11');await type(fid(sh.el,'mo-limit'),'2');}
const example={merchant:'Example Outfitters',requirement:'One online purchase of $40',reward:'$8 back',expires:'2027-03-11',source:'amex',limit:2,enrolled:true};
test('总开关移除：旧总登记状态不生成个人优惠；从唯一入口逐项新建、固定本卡、显示具体商家与条款',async()=>{
 const env=setup();try{const main=env.card('c_a');assert.equal(fid(main,'ent-c_a-perk:0-setup'),null);assert.match(main.textContent,/以前的总登记标记没有记录商家/);assert.equal(merchantOffersOf(state.getState().data.cards.c_a).length,0);
 await fid(main,'mo-add').click();const sh=env.sheet();assert.equal(fid(sh.el,'mo-enrolled').checked,undefined);await fill(sh);fid(sh.el,'mo-enrolled').checked=true;await fid(sh.el,'mo-save').click();await settle();
 const [x]=merchantOffersOf(state.getState().data.cards.c_a);assert.equal(x.merchant,'Example Outfitters');assert.equal(x.source,'amex');assert.equal(x.enrolled,true);assert.equal(merchantOffersOf(state.getState().data.cards.c_b).length,0);
 const r=fid(main,'offer-c_a-'+x.key).parentNode;assert.match(r.textContent,/One online purchase of \$40/);assert.match(r.textContent,/\$8 back; up to twice/);assert.match(main.textContent,/已用 0／2 次/);assert.equal(state.getState().data.cards.c_a.benefitSetup['perk:amexOffers'],true);
 }finally{env.done();await settle();}
});
test('总览新建必须选卡；银行添加状态由用户确认，不默认勾选；新增后进度有具体商家',async()=>{
 const env=setup({mode:'progress'});try{const main=env.benefits();await fid(main,'mo-add').click();const sh=env.sheet();assert.equal(fid(sh.el,'mo-card').value,'');await fill(sh);await fid(sh.el,'mo-save').click();assert.equal(sh.open,true);assert.match(sh.el.textContent,/请选择对应的卡/);
 fid(sh.el,'mo-card').value='c_b';await fid(sh.el,'mo-card').fire('change');await fid(sh.el,'mo-save').click();await settle();const [x]=merchantOffersOf(state.getState().data.cards.c_b);assert.equal(x.enrolled,false);assert.ok(fid(main,'offer-c_b-'+x.key));assert.equal(merchantOffersOf(state.getState().data.cards.c_a).length,0);
 await fid(main,'offer-c_b-'+x.key+'-enroll').click();await settle();assert.equal(merchantOffersOf(state.getState().data.cards.c_b)[0].enrolled,true);assert.equal(fid(main,'offer-c_b-'+x.key),null);await fid(main,'ent-mode-available').click();assert.ok(fid(main,'offer-c_b-'+x.key));
 }finally{env.done();await settle();}
});
test('使用与到账分别更新：等返还的进度保留，次数和原条款不受编辑影响；撤销能恢复',async()=>{
 const env=setup({seed:s=>addMerchantOffer(s,'c_a',example,10)});try{const main=env.benefits(),x=merchantOffersOf(state.getState().data.cards.c_a)[0],base='offer-c_a-'+x.key;await fid(main,base+'-progress').click();let sh=env.sheet();assert.match(sh.el.textContent,/Example Outfitters/);assert.match(sh.el.textContent,/\$8 back/);await type(fid(sh.el,'mo-uses'),'1');fid(sh.el,'mo-waiting').checked=true;await fid(sh.el,'mo-save').click();await settle();assert.equal(merchantOffersOf(state.getState().data.cards.c_a)[0].received,'');assert.match(main.textContent,/等待返还/);
 await fid(main,base+'-progress').click();sh=env.sheet();await type(fid(sh.el,'mo-received'),'$8 posted');fid(sh.el,'mo-waiting').checked=false;await fid(sh.el,'mo-save').click();await settle();const saved=merchantOffersOf(state.getState().data.cards.c_a)[0];assert.equal(saved.uses,1);assert.equal(saved.reward,example.reward);assert.equal(saved.received,'$8 posted');assert.equal(saved.done,false);state.undo();await settle();assert.equal(merchantOffersOf(state.getState().data.cards.c_a)[0].waiting,true);
 }finally{env.done();await settle();}
});
test('未保存的条件修改遇到同步时保留输入，保存只覆盖改过的字段；不覆盖另一台记录的到账',async()=>{
 const env=setup({seed:s=>addMerchantOffer(s,'c_a',example,10)});try{const main=env.card('c_a'),x=merchantOffersOf(state.getState().data.cards.c_a)[0];await fid(main,'offer-c_a-'+x.key+'-edit').click();const sh=env.sheet();await type(fid(sh.el,'mo-requirement'),'Updated requirement');state.mutate(s=>{const o=s.data.cards.c_a.merchantOffers[0];o.received='Another device receipt';o.note='Other device note';o.enrolled=false;});await settle();assert.equal(fid(sh.el,'mo-requirement').value,'Updated requirement');await fid(sh.el,'mo-save').click();await settle();const out=merchantOffersOf(state.getState().data.cards.c_a)[0];assert.equal(out.requirement,'Updated requirement');assert.equal(out.received,'Another device receipt');assert.equal(out.note,'Other device note','表单里有、没改的字段不盖回旧值');assert.equal(out.enrolled,false);
 }finally{env.done();await settle();}
});
test('校验错误不关面板；未保存退出先确认，删除有确认、可撤销且保留原记录',async()=>{
 const env=setup({seed:s=>addMerchantOffer(s,'c_a',example,10)});try{const main=env.card('c_a'),x=merchantOffersOf(state.getState().data.cards.c_a)[0];await fid(main,'offer-c_a-'+x.key+'-edit').click();let sh=env.sheet();await type(fid(sh.el,'mo-merchant'),'');await fid(sh.el,'mo-save').click();assert.equal(sh.open,true);assert.match(sh.el.textContent,/请填写商家名/);await type(fid(sh.el,'mo-merchant'),'Unsaved');env.answer=false;sh.tryClose();await settle();assert.equal(sh.open,true);assert.ok(env.confirms.length>0);env.answer=true;await fid(sh.el,'mo-delete').click();await settle();assert.equal(merchantOffersOf(state.getState().data.cards.c_a).length,0);assert.equal(state.getState().data.cards.c_a.merchantOffers[0].deleted,true);assert.ok(!env.toasts.includes(t('mo.gone')),'主动删除不误报项目丢失');state.undo();await settle();assert.equal(merchantOffersOf(state.getState().data.cards.c_a)[0].merchant,example.merchant);
 }finally{env.done();await settle();}
});
test('离开页面与卡删除时关面板；总览尚未选卡的新表单不会被无关更新关掉',async()=>{
 const env=setup();try{let main=env.benefits();await fid(main,'mo-add').click();let sh=env.sheet();await type(fid(sh.el,'mo-merchant'),'Typed while syncing');state.mutate(s=>{s.data.cards.c_a.notes='Other change';});await settle();assert.equal(sh.open,true);assert.equal(fid(sh.el,'mo-merchant').value,'Typed while syncing');env.handle.cleanup();assert.equal(sh.open,false);
 main=env.card('c_a');await fid(main,'mo-add').click();sh=env.sheet();state.mutate(s=>{s.data.cards.c_a.deleted=true;});await settle();assert.equal(sh.open,false);
 }finally{env.done();await settle();}
});
test('账户临时优惠不再自动显示或问登记；手动记录后两页只显示一项，旧登记状态保留',async()=>{
 for(const lang of ['zh-Hans','zh-Hant-TW','en']){const env=setup({lang,seed:s=>{s.data.cards.c_a.benefitSetup['perk:venueOffer']=true;}});try{
 const main=env.card('c_a');assert.equal(fid(main,'ent-c_a-perk:1'),null);assert.doesNotMatch(main.textContent,/Venue food and drink concessions/);assert.doesNotMatch(main.textContent,/(?:mo|ent)\.[A-Za-z]|undefined|NaN|\{name\}/);
 const d=fid(main,'ent-c_a-perk:0').parentNode,links=all(d,x=>x.tag==='a');assert.equal(links.length,1);assert.equal(links[0].attrs.href,'https://www.americanexpress.com/en-us/benefits/offers/');assert.equal(links[0].attrs.target,'_blank');assert.equal(links[0].attrs.rel,'noopener noreferrer');
 const before=structuredClone(state.getState().data.cards.c_a.benefitSetup);await fid(main,'mo-add').click();const sh=env.sheet();assert.doesNotMatch(sh.el.textContent,/mo\.[A-Za-z]|undefined|NaN/);assert.equal(!!fid(sh.el,'mo-enrolled').checked,false);await fill(sh);fid(sh.el,'mo-enrolled').checked=true;await fid(sh.el,'mo-save').click();await settle();
 const c=state.getState().data.cards.c_a;assert.deepEqual(c.benefitSetup,before);assert.equal(c.merchantOffers.length,1);const key='offer-c_a-'+c.merchantOffers[0].key;assert.ok(fid(main,key));assert.equal(fid(main,'ent-c_a-perk:1'),null);
 const projected=cardEntitlements(state.getState(),c,DAY);assert.equal(projected.filter(x=>x.type==='merchantOffer').length,1);assert.ok(!projected.some(x=>x.infoKey==='venueOffer'));
 const overview=env.benefits();assert.ok(fid(overview,key));assert.equal(fid(overview,'ent-c_a-perk:1'),null);assert.doesNotMatch(overview.textContent,/(?:mo|ent)\.[A-Za-z]|undefined|NaN/);
 state.mutate(s=>{s.data.cards.c_a.status='closed';});await settle();const closed=env.card('c_a');assert.doesNotMatch(closed.textContent,/Venue food and drink concessions/);assert.ok(fid(closed,key),'已停卡仍保留手动优惠历史');
 }finally{env.done();await settle();}}
});
test('已停卡的优惠仍可在卡片页查历史、修改到账记录；总览继续显示等待返还的项目',async()=>{
 const env=setup({mode:'progress',seed:s=>{addMerchantOffer(s,'c_a',{...example,uses:1,waiting:true},10);s.data.cards.c_a.status='closed';}});try{const x=merchantOffersOf(state.getState().data.cards.c_a)[0];let main=env.benefits();assert.ok(fid(main,'offer-c_a-'+x.key));assert.match(main.textContent,/已停卡/);assert.equal(fid(main,'offer-c_a-'+x.key+'-enroll'),null);main=env.card('c_a');assert.ok(fid(main,'offer-c_a-'+x.key));assert.equal(fid(main,'mo-add'),null);assert.match(main.textContent,/One online purchase of \$40/);
 await fid(main,'offer-c_a-'+x.key+'-progress').click();let sh=env.sheet();await type(fid(sh.el,'mo-received'),'$8 posted');fid(sh.el,'mo-waiting').checked=false;await fid(sh.el,'mo-save').click();await settle();
 assert.equal(sh.open,false);const y=merchantOffersOf(state.getState().data.cards.c_a)[0];assert.deepEqual([y.received,y.waiting,y.uses],['$8 posted',false,1]);assert.ok(!env.toasts.includes(t('mo.gone')));
 // 删掉最后一项：这一节没了，焦点落到卡名，不丢在页面外
 await fid(main,'offer-c_a-'+x.key+'-edit').click();sh=env.sheet();await fid(sh.el,'mo-delete').click();await settle();assert.equal(fid(main,'offer-c_a-'+x.key),null);assert.equal(document.activeElement?.dataset?.fid,'lp-title');
 }finally{env.done();await settle();}
});
test('未知日期不伪造倒计时；按商家、消费条件、优惠内容和卡筛选',async()=>{
 const env=setup({seed:s=>{addMerchantOffer(s,'c_a',{...example,expires:''},10);addMerchantOffer(s,'c_b',{...example,merchant:'Example Cafe',requirement:'Any qualifying drinks'},11);}});try{const main=env.benefits();assert.match(main.textContent,/到期日未记录/);const search=fid(main,'ent-search');await type(search,'drinks');assert.match(main.textContent,/Example Cafe/);assert.doesNotMatch(main.textContent,/Example Outfitters/);await type(search,'');const card=fid(main,'ent-card');card.value='c_a';await card.fire('change');assert.match(main.textContent,/Example Outfitters/);assert.doesNotMatch(main.textContent,/Example Cafe/);
 }finally{env.done();await settle();}
});


test('切换新优惠对应的卡后需重新确认登记，不把另一张卡的确认带过来',async()=>{
 const env=setup();try{const main=env.benefits();await fid(main,'mo-add').click();const sh=env.sheet();fid(sh.el,'mo-card').value='c_a';await fid(sh.el,'mo-card').fire('change');fid(sh.el,'mo-enrolled').checked=true;fid(sh.el,'mo-card').value='c_b';await fid(sh.el,'mo-card').fire('change');assert.equal(fid(sh.el,'mo-enrolled').checked,false);await fill(sh);await fid(sh.el,'mo-save').click();await settle();assert.equal(merchantOffersOf(state.getState().data.cards.c_b)[0].enrolled,false);assert.equal(merchantOffersOf(state.getState().data.cards.c_a).length,0);
 }finally{env.done();await settle();}
});

test('跨日刷新按新的日期排除已过期优惠，不需离开页面重开',async()=>{
 const env=setup({mode:'available',seed:s=>addMerchantOffer(s,'c_a',{...example,expires:DAY},10)});try{const main=env.benefits(),x=merchantOffersOf(state.getState().data.cards.c_a)[0];assert.ok(fid(main,'offer-c_a-'+x.key));env.ctx.today=()=> '2026-12-25';env.handle.onChange({source:'day'});assert.equal(fid(main,'offer-c_a-'+x.key),null);await fid(main,'ent-mode-all').click();assert.match(main.textContent,/已过期/);assert.ok(fid(main,'offer-c_a-'+x.key));
 }finally{env.done();await settle();}
});

test('开卡奖励与券台账共用一份记录：可直接关联现有券，原到期和使用记录不复制、不改写',async()=>{
 const env=setup({seed:s=>{s.data.cards.c_a.sub={...s.data.cards.c_a.sub,offer:'Example welcome reward with a certificate'};s.data.cards.c_a.extra=[{key:'x_old',name:'Example night',count:1,period:'once',voucher:true}];s.data.vouchers.v=normalizeVoucher({id:'v',card:'c_a',benefit:'x_old',issued:'2026-10-09',expires:'2027-10-09'},'v');}});try{const main=env.card('c_a');assert.equal(fid(main,'cd-sub-vch').textContent,t('card.subVch'));const before=JSON.stringify(state.getState().data.vouchers);await fid(main,'cd-sub-vch').click();const sh=env.sheet();assert.ok(sh.el.children[0].textContent.includes(t('card.subVchOr')));const link=fid(sh.el,'sv-link-x_old');assert.ok(link);await link.click();await settle();assert.equal(state.getState().data.cards.c_a.extra.length,1);assert.equal(state.getState().data.cards.c_a.extra[0].source,'sub');assert.equal(JSON.stringify(state.getState().data.vouchers),before);assert.ok(fid(main,'cd-sub-vch-view'));assert.equal(fid(main,'cd-sub-vch'),null);assert.match(main.textContent,/这与开卡奖励关联的是同一份券记录/);
 }finally{env.done();await settle();}
});

test('同一优惠的互斥版本说明选用状态；改选不叠加额度、不移动以前的使用记录',async()=>{
 const ex={...p,benefits:[{key:'earlier',name:nm('Earlier account version'),value:11,period:'half',who:'cohort',cond:nm('Existing accounts only'),optGroup:'oneOffer'},{key:'later',name:nm('Later application version'),value:11,period:'once',until:'2027-01-01',who:'cohort',cond:nm('Selected applications only'),optGroup:'oneOffer'}]};useCatalog([ex]);
 const env=setup({seed:s=>{setOpt(s,'c_a','earlier',true,10);s.data.usage.u=normalizeUsage({id:'u',card:'c_a',benefit:'earlier',date:'2026-12-01',amount:11},'u');}});
 try{const main=env.card('c_a'),before=JSON.stringify(state.getState().data.usage);assert.match(fid(main,'ben-earlier').parentNode.textContent,/当前选用的版本/);assert.equal(fid(main,'opt-back-later').textContent,'改选这个版本');assert.match(fid(main,'ben-later').parentNode.textContent,/已选另一版本：Earlier account version/);await fid(main,'opt-back-later').click();await settle();assert.equal(state.getState().data.cards.c_a.opt.earlier,false);assert.equal(state.getState().data.cards.c_a.opt.later,true);assert.equal(JSON.stringify(state.getState().data.usage),before);assert.match(fid(main,'ben-later').parentNode.textContent,/当前选用的版本/);assert.match(fid(main,'ben-earlier').parentNode.textContent,/额度不叠加/);assert.equal(fid(main,'opt-back-earlier').textContent,'改选这个版本');
 }finally{env.done();useCatalog([p]);await settle();}
});

test('银行的优惠计划说明写着须先登记：没有旧标记的卡也不进「确认与激活」，只在逐项记录时问登记',async()=>{
 const ex={...p,perks:[classifiedPerk('offers',nm('Example Offers: enroll first and pay with the enrolled card'),{key:'amexOffers',offerProgram:'amex'})]};useCatalog([ex]);
 const env=setup({mode:'progress',seed:s=>{for(const id of ['c_a','c_b'])s.data.cards[id].benefitSetup={};}});
 try{const rows=cardEntitlements(state.getState(),state.getState().data.cards.c_a,DAY).filter(r=>r.offerProgram);assert.equal(rows.length,1);assert.deepEqual([rows[0].setupNeeded,rows[0].progress,rows[0].setup],[false,false,null]);
 const main=env.benefits();assert.equal(fid(main,'ent-c_a-perk:0'),null);assert.equal(fid(main,'ent-c_b-perk:0'),null);await fid(main,'ent-mode-all').click();assert.ok(fid(main,'ent-c_a-perk:0'));assert.ok(fid(main,'ent-c_b-perk:0'));assert.equal(fid(main,'ent-c_a-perk:0-add-offer'),null);assert.equal(fid(main,'ent-c_b-perk:0-add-offer'),null);
 assert.equal(all(main,x=>x.tag==='button'&&x.textContent===t('mo.add')).length,1,'所有卡片的说明不重复提供同一个录入按钮');assert.doesNotMatch(main.textContent,/以前的总登记标记/);
 const pick=fid(main,'ent-card');pick.value='c_b';await pick.fire('change');assert.match(fid(main,'mo-add').attrs['aria-label'],/2002/);await fid(main,'mo-add').click();const sh=env.sheet();assert.equal(fid(sh.el,'mo-card'),null,'选卡筛选后的唯一入口固定该卡');assert.match(sh.el.textContent,/2002/);assert.equal(fid(sh.el,'mo-source').value,'amex');
 }finally{env.done();useCatalog([p]);await settle();}
});

test('互斥版本都没确认时：两项都只问有没有、不替用户选、不进可用，也不出现字面的 null（三种语言）',async()=>{
 const ex={...p,benefits:[{key:'earlier',name:nm('Earlier account version'),value:11,period:'half',who:'cohort',cond:nm('Existing accounts only'),optGroup:'oneOffer'},{key:'later',name:nm('Later application version'),value:11,period:'once',until:'2027-01-01',who:'cohort',cond:nm('Selected applications only'),optGroup:'oneOffer'}]};useCatalog([ex]);
 try{for(const lang of ['zh-Hans','zh-Hant-TW','en']){const env=setup({lang});try{const main=env.card('c_a');
  for(const k of ['earlier','later']){const li=fid(main,'ben-'+k).parentNode;assert.doesNotMatch(li.textContent,/null|undefined/,`${lang} ${k}`);assert.ok(li.textContent.includes(t('mo.versionHelp')));assert.ok(!li.textContent.includes(t('mo.versionChosen')));assert.ok(fid(main,'opt-yes-'+k));}
  assert.deepEqual(state.getState().data.cards.c_a.opt,{});await fid(main,'ent-mode-available').click();assert.equal(fid(main,'ben-earlier'),null);assert.equal(fid(main,'ben-later'),null);
 }finally{env.done();await settle();}}}finally{useCatalog([p]);}
});

test('券列表的「关联为开卡奖励券」：只给能关联的自建券（消费达标的不给），读屏带名字；关联后券台账不变；面板里已有项排在新建前面',async()=>{
 const env=setup({seed:s=>{s.data.cards.c_a.sub={...s.data.cards.c_a.sub,offer:'Example welcome reward with a certificate'};s.data.cards.c_a.extra=[{key:'x_old',name:'Example night',count:1,period:'once',voucher:true},{key:'x_goal',name:'Spend night',count:1,period:'once',voucher:true,goalRule:'spend'}];s.data.vouchers.v=normalizeVoucher({id:'v',card:'c_a',benefit:'x_old',issued:'2026-10-09',expires:'2027-10-09',used:'2026-11-01'},'v');}});
 try{const main=env.card('c_a'),before=JSON.stringify(state.getState().data.vouchers);const btn=fid(main,'ben-x_old-welcome');assert.ok(btn);assert.match(btn.attrs['aria-label'],/Example night/);assert.equal(fid(main,'ben-x_goal-welcome'),null);
 await fid(main,'cd-sub-vch').click();const sh=env.sheet(),form=sh.el.children[0],at=f=>form.children.findIndex(c=>c.querySelector?.(`[data-fid="${f}"]`)||c.dataset?.fid===f);
 assert.ok(at('sv-link-x_old')>=0&&at('sv-link-x_old')<at('sv-name'),'已有的券排在新建字段前面');assert.equal(fid(sh.el,'sv-link-x_goal'),null);assert.ok(sh.el.textContent.includes(t('mo.newVoucher')));sh.close();await settle();
 await fid(main,'ben-x_old-welcome').click();await settle();const ex=state.getState().data.cards.c_a.extra;assert.equal(ex.find(e=>e.key==='x_old').source,'sub');assert.equal(ex.find(e=>e.key==='x_goal').source,undefined);assert.equal(ex.length,2);
 assert.equal(JSON.stringify(state.getState().data.vouchers),before,'签发、到期、使用都不变');assert.equal(fid(main,'ben-x_old-welcome'),null);assert.match(main.textContent,/这与开卡奖励关联的是同一份券记录/);
 }finally{env.done();await settle();}
});

test('取消关联过的旧券列在上面，选「新建另一项券」时真的另建：旧项名字、张数、券都不变',async()=>{
 const env=setup({seed:s=>{s.data.cards.c_a.sub={...s.data.cards.c_a.sub,offer:'Example welcome reward with a certificate'};s.data.cards.c_a.extra=[{key:'x_sub',name:'Old night',count:1,period:'once',voucher:true}];s.data.vouchers.v=normalizeVoucher({id:'v',card:'c_a',benefit:'x_sub',issued:'2026-03-01',expires:'2027-03-01',used:'2026-05-01'},'v');}});
 try{const main=env.card('c_a'),before=JSON.stringify(state.getState().data.vouchers);await fid(main,'cd-sub-vch').click();const sh=env.sheet();assert.ok(fid(sh.el,'sv-link-x_sub'));await type(fid(sh.el,'sv-name'),'Companion pass');await type(fid(sh.el,'sv-count'),'2');await fid(sh.el,'sv-save').click();await settle();
 const ex=state.getState().data.cards.c_a.extra;assert.deepEqual(ex.map(e=>[e.key,e.name,e.count,e.source||'']),[['x_sub','Old night',1,''],['x_sub2','Companion pass',2,'sub']]);assert.equal(JSON.stringify(state.getState().data.vouchers),before);
 }finally{env.done();await settle();}
});

test('新建、修改的提示分开写；英文次数单复数',()=>{
 setLang('en');try{assert.equal(t('mo.usesOpen',{n:1}),'1 use recorded · maximum not recorded');assert.equal(t('mo.usesOpen',{n:2}),'2 uses recorded · maximum not recorded');assert.notEqual(t('mo.added'),t('mo.saved'));}finally{setLang('zh-Hans');}
 assert.equal(t('mo.added'),'已记录商家优惠');
});


test('三语卡片页只保留一个商家优惠录入按钮，自订福利打开独立的额度与周期表单',async()=>{
 for(const lang of ['zh-Hans','zh-Hant-TW','en']){const env=setup({lang});try{
 const main=env.card('c_a');assert.equal(all(main,x=>x.tag==='button'&&x.textContent===t('mo.add')).length,1);assert.equal(fid(main,'ent-c_a-perk:0-add-offer'),null);assert.ok(fid(main,'cd-add-x'));
 await fid(main,'mo-add').click();let sh=env.sheet();assert.ok(fid(sh.el,'mo-merchant'));assert.ok(fid(sh.el,'mo-requirement'));assert.equal(fid(sh.el,'x-period'),null);assert.equal(fid(sh.el,'mo-source').value,'amex');sh.close();await settle();assert.equal(document.activeElement?.dataset?.fid,'mo-add','关闭后回到唯一入口');
 await fid(main,'cd-add-x').click();sh=env.sheet();assert.ok(fid(sh.el,'x-name'));assert.ok(fid(sh.el,'x-amount'));assert.ok(fid(sh.el,'x-period'));assert.equal(fid(sh.el,'mo-merchant'),null);assert.equal(merchantOffersOf(state.getState().data.cards.c_a).length,0,'打开另一个表单不会创建优惠');
 }finally{env.done();await settle();}}
});


test('集中补齐的银行计划都有自己的官方链接和来源建议，单卡与总览不新增重复录入按钮（三语）',async()=>{
 const programs=[['amex','amex','americanexpress.com'],['chase','chase','chase.com'],['boa','boa','bankofamerica.com'],['usbank','usbank','usbank.com'],['capone','capone','capitalone.com'],['citi','citi','citi.com'],['wf','wf','wellsfargo.com','wf-active-cash'],['citi','macysAmex','macys.com','citi-macys-amex']];
 try{for(const lang of ['zh-Hans','zh-Hant-TW','en'])for(const [issuer,program,host,id] of programs){
  const ex={...p,id:id||p.id,issuer,perks:[]};useCatalog([ex]);const env=setup({lang,productId:ex.id,seed:s=>{s.data.cards.c_a.au=issuer==='chase';}});try{
   const main=env.card('c_a'),r=fid(main,'ent-c_a-offerProgram:'+program);assert.ok(r,issuer);const box=r.parentNode,links=all(box,x=>x.tag==='a');assert.equal(links.length,1);assert.ok(new URL(links[0].attrs.href).hostname.endsWith(host));assert.equal(links[0].attrs.target,'_blank');assert.doesNotMatch(main.textContent,/mo\.|undefined|NaN/);assert.equal(all(main,x=>x.tag==='button'&&x.textContent===t('mo.add')).length,1);assert.equal(fid(main,'ent-c_a-offerProgram:'+program+'-setup'),null);
   if(issuer==='chase')assert.match(box.textContent,/附卡|Authorized users/);
   await fid(main,'mo-add').click();const sh=env.sheet();assert.equal(fid(sh.el,'mo-source').value,program);assert.equal(!!fid(sh.el,'mo-enrolled').checked,false);sh.close();
   const overview=env.benefits();assert.equal(all(overview,x=>x.tag==='button'&&x.textContent===t('mo.add')).length,1);assert.ok(fid(overview,'ent-c_a-offerProgram:'+program));
  }finally{env.done();await settle();}
 }}finally{useCatalog([p]);}
});
