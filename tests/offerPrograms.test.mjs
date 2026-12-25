// 公开计划的查看渠道用编造记录验收；不登录银行、不核实私人资格、不把优惠算成余额。
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {offerProgramFor,offerProgramInfo,OFFER_PROGRAM_IDS} from '../src/core/offerPrograms.js';
import {cardEntitlements} from '../src/core/entitlements.js';
import {useCatalog,text} from '../src/core/catalog.js';
import {blankState,normalizeCard,normalizeState} from '../src/core/store.js';
import {addMerchantOffer,merchantOffersOf,OFFER_PROGRAMS} from '../src/core/personalOffers.js';
import {CARDS} from '../src/data/catalog.js';
import {classifiedPerk,L} from '../src/data/l.js';
import {publicOfferLinks} from '../src/ui/personalOffers.js';
import {installDom,all} from './helpers/dom.mjs';
import {setLang,t} from '../src/i18n.js';
const day='2026-12-24',nm=s=>L(s,s,s);
after(()=>{useCatalog();setLang('zh-Hans');});
const prod={id:'example',issuer:'chase',kind:'personal',name:'Example card',benefits:[],perks:[]};
function world(patch={}){const s=blankState();s.data.cards.c=normalizeCard({id:'c',product:prod.id,status:'active',...patch},'c');return s;}

test('计划按发行范围匹配：不凭 Amex 卡组织、发行银行字样或品牌收购推断个人资格',()=>{
 for(const bank of ['amex','chase','boa','usbank','capone','citi'])assert.equal(offerProgramFor({...prod,issuer:bank}),bank);
 assert.equal(offerProgramFor({...prod,issuer:'other',network:'amex',bank:'Chase'}),null);
 assert.equal(offerProgramFor({...prod,issuer:'apple',bank:'Chase'}),null);
 assert.equal(offerProgramFor({...prod,issuer:'discover'}),null);
 assert.equal(offerProgramFor({...prod,issuer:'amex',kind:'corporate'}),null);
 assert.equal(offerProgramFor({...prod,issuer:'wf',id:'wf-active-cash'}),'wf');
 assert.equal(offerProgramFor({...prod,issuer:'wf',id:'micro-center-insider'}),null);
 assert.equal(offerProgramFor({...prod,issuer:'wf',id:'future-unknown'}),null);
 assert.equal(offerProgramFor({...prod,issuer:'wf',id:'wf-active-cash',kind:'business'}),null);
 assert.equal(offerProgramFor({...prod,issuer:'citi',id:'citi-macys-amex',network:'amex'}),'macysAmex');
 assert.equal(offerProgramInfo('__proto__'),null);assert.equal(offerProgramInfo('unknown'),null);
});

test('缺失的计划集中补齐：只是完整目录说明，不生成登记、消费、额度、券或待办',()=>{
 useCatalog([prod]);try{const s=world(),before=JSON.stringify(s);const rows=cardEntitlements(s,s.data.cards.c,day),r=rows.find(x=>x.offerProgram==='chase');
 assert.ok(r);assert.equal(rows.filter(x=>x.offerProgram).length,1);assert.deepEqual([r.type,r.category,r.setup,r.setupNeeded,r.available,r.progress],['info','offers',null,false,false,false]);assert.deepEqual(r.refs,[]);assert.equal(JSON.stringify(s),before);
 s.data.cards.c.status='closed';assert.ok(!cardEntitlements(s,s.data.cards.c,day).some(x=>x.offerProgram));
 }finally{useCatalog();}
});

test('已有优惠计划说明不重复生成：原 key、核对引用、旧总登记和手动记录全部保留',()=>{
 const p={...prod,perks:[classifiedPerk('offers',nm('Chase Offers: enroll before use'),{key:'chaseOffers',offerProgram:'chase'})]};useCatalog([p]);try{
 const s=world({benefitSetup:{'perk:chaseOffers':true}});addMerchantOffer(s,'c',{merchant:'Example shop',requirement:'Eligible purchase',reward:'One reward',source:'chase',enrolled:true},1);const before=JSON.stringify(s);
 const rows=cardEntitlements(s,s.data.cards.c,day),programs=rows.filter(x=>x.offerProgram);assert.equal(programs.length,1);assert.equal(programs[0].key,'perk:0');assert.deepEqual(programs[0].refs,['perk:0']);assert.equal(programs[0].setup,null);assert.equal(programs[0].legacyProgramSetup,true);assert.equal(rows.filter(x=>x.type==='merchantOffer').length,1);assert.equal(JSON.stringify(s),before);
 }finally{useCatalog();}
});

test('完整公开目录的所有计划行都有官方渠道且不重复；原说明引用不挪动',()=>{
 useCatalog();for(const p of CARDS){const s=blankState();const c=normalizeCard({id:'demo',product:p.id,status:'active'},'demo');s.data.cards.demo=c;
 const rows=cardEntitlements(s,c,day),programs=rows.filter(x=>x.offerProgram),expected=new Set((p.perks||[]).filter(x=>x.offerProgram).map(x=>x.offerProgram));const inferred=offerProgramFor(p);if(inferred)expected.add(inferred);
 assert.deepEqual(new Set(programs.map(x=>x.offerProgram)),expected,p.id);assert.equal(programs.length,expected.size,p.id+' 不能重复');
 for(const r of programs){assert.ok(offerProgramInfo(r.offerProgram),p.id);assert.equal(r.setupNeeded,false);assert.equal(r.available,false);assert.equal(r.progress,false);}
 for(const [i,entry] of p.perks.entries())if(entry.offerProgram)assert.deepEqual(programs.find(x=>x.offerProgram===entry.offerProgram).refs,['perk:'+i]);
 }
});

test('各计划官方链接在三语下有名称、安全新标签、不带卡资料；未知计划没有伪造入口',()=>{
 const dom=installDom();try{for(const lang of ['zh-Hans','zh-Hant-TW','en']){setLang(lang);for(const id of OFFER_PROGRAM_IDS){const info=offerProgramInfo(id);assert.match(info.url,/^https:\/\//);assert.ok(info.sources.length);assert.ok(text(info.note,lang));
 const row=publicOfferLinks(id),links=all(row,x=>x.tag==='a');assert.equal(links.length,1);assert.equal(links[0].attrs.href,info.url);assert.equal(links[0].attrs.target,'_blank');assert.equal(links[0].attrs.rel,'noopener noreferrer');assert.ok(row.textContent.includes(info.name));assert.doesNotMatch(row.textContent,/mo\.|undefined|NaN|\{name\}/);assert.notEqual(t('mo.source.'+id),'mo.source.'+id);
 }}assert.equal(publicOfferLinks('unknown'),null);
 }finally{dom.restore();setLang('zh-Hans');}
});

test('新增来源可逐项保存与整理，仍保持私人的条件、登记和实际到账；未知旧来源不丢',()=>{
 const s=world();for(const source of OFFER_PROGRAM_IDS){assert.ok(OFFER_PROGRAMS.includes(source));assert.ok(addMerchantOffer(s,'c',{merchant:'Example '+source,requirement:'Eligible purchase',reward:'Reward as written',source,enrolled:false},1));}
 assert.ok(addMerchantOffer(s,'c',{merchant:'Future source',requirement:'Eligible purchase',reward:'Reward as written',source:'futureProgram'},2));
 const out=normalizeState(JSON.parse(JSON.stringify(s)));assert.deepEqual(merchantOffersOf(out.data.cards.c).map(x=>x.source),[...OFFER_PROGRAM_IDS,'futureProgram']);assert.ok(merchantOffersOf(out.data.cards.c).every(x=>!x.enrolled&&!x.waiting&&x.uses===0));
});
