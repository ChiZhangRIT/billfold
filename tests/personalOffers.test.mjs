// 只用编造的商家、卡和条款；不读取个人优惠、不连接银行。
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankState,normalizeCard,normalizeState,mergeStates} from '../src/core/store.js';
import {readMerchantOffer,addMerchantOffer,updateMerchantOffer,removeMerchantOffer,merchantOffersOf,merchantOfferStatus,offerUrl} from '../src/core/personalOffers.js';
import {cardEntitlements,visibleEntitlements} from '../src/core/entitlements.js';
const DAY='2026-12-24';
const offer={merchant:'Example Outfitters',requirement:'Spend $40 online in one purchase',reward:'$8 back, at most twice',expires:'2027-03-11',limit:2,source:'amex',enrolled:false};
function world(){const s=blankState();s.data.cards.c=normalizeCard({id:'c',status:'active',name:'Example card',fee:95,benefitSetup:{'perk:amexOffers':true},extra:[{key:'x_keep',name:'Keep this certificate',count:1,period:'once',voucher:true}],sub:{offer:'Example bonus'},future:{keep:1}},'c');s.data.cards.c2=normalizeCard({id:'c2',name:'Another card',status:'active'},'c2');return s;}
const current=s=>merchantOffersOf(s.data.cards.c)[0];
test('逐项记录：只写指定卡；条件与奖励原话保留，不复制总登记状态，不生成用量、券或开卡奖励',()=>{
 const s=world(),extras=JSON.stringify(s.data.cards.c.extra),sub=JSON.stringify(s.data.cards.c.sub);const key=addMerchantOffer(s,'c',offer,10);
 assert.match(key,/^mo_/);const x=current(s);assert.equal(x.merchant,'Example Outfitters');assert.equal(x.reward,offer.reward);assert.equal(x.enrolled,false);assert.equal(x.uses,0);assert.equal(x.waiting,false);assert.equal(x.received,'');
 assert.equal(merchantOffersOf(s.data.cards.c2).length,0);assert.equal(s.data.cards.c.benefitSetup['perk:amexOffers'],true);assert.equal(JSON.stringify(s.data.cards.c.extra),extras);assert.equal(JSON.stringify(s.data.cards.c.sub),sub);assert.deepEqual(s.data.usage,{});assert.deepEqual(s.data.vouchers,{});assert.deepEqual(s.data.cards.c.future,{keep:1});
});
test('条件、优惠、日期、次数与链接验证：拒绝无效输入，不把积分或比例解析成美元',()=>{
 for(const [patch,error] of [[{merchant:''},'mo.err.merchant'],[{requirement:''},'mo.err.requirement'],[{reward:''},'mo.err.reward'],[{expires:'2027-02-30'},'mo.err.date'],[{from:'2027-04-01'},'mo.err.range'],[{limit:0},'mo.err.limit'],[{uses:-1},'mo.err.uses'],[{uses:3},'mo.err.usesLimit'],[{url:'javascript:alert(1)'},'mo.err.url'],[{url:'https://user:pass@example.com'},'mo.err.url']])assert.equal(readMerchantOffer({...offer,...patch}).error,error);
 const r=readMerchantOffer({...offer,reward:'1,500 points after a qualifying stay',expires:'',limit:null,url:'https://example.com/terms'});assert.equal(r.error,null);assert.equal(r.clean.reward,'1,500 points after a qualifying stay');assert.equal(r.clean.limit,null);assert.equal(offerUrl('data:text/html,x'),null);assert.equal(offerUrl(''), '');
});
test('登记、使用、等待返还、完成相互独立；多次优惠可剩余可用，同时等待已用部分的返还',()=>{
 const s=world(),key=addMerchantOffer(s,'c',offer,10);let st=merchantOfferStatus(s.data.cards.c,current(s),DAY);assert.equal(st.available,false);assert.equal(st.progress,true);
 updateMerchantOffer(s,'c',key,{enrolled:true},20);st=merchantOfferStatus(s.data.cards.c,current(s),DAY);assert.equal(st.available,true);assert.equal(st.progress,false);
 updateMerchantOffer(s,'c',key,{uses:1,waiting:true},30);st=merchantOfferStatus(s.data.cards.c,current(s),DAY);assert.equal(st.available,true);assert.equal(st.progress,true);assert.equal(current(s).received,'');
 updateMerchantOffer(s,'c',key,{received:'$8 posted',waiting:false},40);assert.equal(current(s).uses,1);assert.equal(current(s).done,false);assert.equal(merchantOfferStatus(s.data.cards.c,current(s),DAY).available,true);
 updateMerchantOffer(s,'c',key,{uses:2,waiting:true},50);st=merchantOfferStatus(s.data.cards.c,current(s),DAY);assert.equal(st.available,false);assert.equal(st.progress,true);
 updateMerchantOffer(s,'c',key,{done:true},60);assert.equal(merchantOfferStatus(s.data.cards.c,current(s),DAY).progress,false);assert.equal(current(s).waiting,false);assert.equal(current(s).received,'$8 posted');
});
test('期限不虚构重置：尚未开始或已过期的不列可用；过期后仍可等待返还，停卡后仅保留记录',()=>{
 const s=world(),key=addMerchantOffer(s,'c',{...offer,enrolled:true},10);const c=s.data.cards.c;
 assert.equal(merchantOfferStatus(c,current(s),'2027-03-11').available,true);assert.equal(merchantOfferStatus(c,current(s),'2027-03-12').available,false);
 updateMerchantOffer(s,'c',key,{waiting:true,uses:1},20);assert.equal(merchantOfferStatus(s.data.cards.c,current(s),'2027-03-12').progress,true);
 updateMerchantOffer(s,'c',key,{from:'2027-01-01'},30);assert.equal(merchantOfferStatus(s.data.cards.c,current(s),DAY).future,true);assert.equal(merchantOfferStatus(s.data.cards.c,current(s),DAY).available,false);
 s.data.cards.c.status='closed';assert.equal(merchantOfferStatus(s.data.cards.c,current(s),'2027-01-03').available,false);assert.equal(addMerchantOffer(s,'c',offer),null);assert.equal(current(s).uses,1);
});
test('全部、可用与进度读取同一项；按期限排，条件可搜索，完成／过期不删除历史',()=>{
 const s=world(),a=addMerchantOffer(s,'c',{...offer,enrolled:true},10),b=addMerchantOffer(s,'c',{...offer,merchant:'Example Cafe',expires:'2027-01-02',enrolled:true},20);
 const personalRows=()=>cardEntitlements(s,s.data.cards.c,DAY).filter(r=>r.type==='merchantOffer');assert.ok(cardEntitlements(s,s.data.cards.c,DAY).some(r=>r.def?.key==='x_keep'),'原券仍在目录');let rows=personalRows();assert.deepEqual(visibleEntitlements(rows,'available').map(r=>r.offer.key),[b,a]);assert.ok(rows.every(r=>r.type==='merchantOffer'&&r.category==='offers'));assert.equal(rows[0].note.includes('$40'),true);
 updateMerchantOffer(s,'c',a,{done:true},30);rows=personalRows();assert.equal(visibleEntitlements(rows,'available').length,1);assert.equal(visibleEntitlements(rows,'all').length,2);assert.equal(visibleEntitlements(rows,'progress').length,0);
});
test('软删除和字段合并：保留已用／到账、未识别字段，拒绝跨卡和已删记录的写入',()=>{
 const s=world(),key=addMerchantOffer(s,'c',{...offer,uses:1,received:'800 points',future:true},10);
 s.data.cards.c.merchantOffers[0].future={keep:true};const before=JSON.stringify(current(s));
 assert.equal(updateMerchantOffer(s,'c2',key,{enrolled:true}),null);assert.equal(JSON.stringify(current(s)),before);
 updateMerchantOffer(s,'c',key,{note:'Online only'},20);assert.equal(current(s).reward,offer.reward);assert.equal(current(s).uses,1);assert.deepEqual(current(s).future,{keep:true});
 assert.ok(removeMerchantOffer(s,'c',key,30));assert.equal(merchantOffersOf(s.data.cards.c).length,0);assert.equal(s.data.cards.c.merchantOffers[0].received,'800 points');assert.equal(s.data.cards.c.merchantOffers[0].deleted,true);assert.equal(updateMerchantOffer(s,'c',key,{merchant:'No'}),null);
});
test('备份／同步整理保留私人优惠，重复整理不变；旧卡没有此字段时不添加空数组',()=>{
 const s=world(),key=addMerchantOffer(s,'c',offer,10);assert.ok(!('merchantOffers' in s.data.cards.c2));
 const round=normalizeState(JSON.parse(JSON.stringify(s)));assert.equal(merchantOffersOf(round.data.cards.c)[0].key,key);assert.deepEqual(normalizeState(round),round);
 const other=JSON.parse(JSON.stringify(round));updateMerchantOffer(other,'c',key,{enrolled:true,note:'Saved on another device'},20);
 assert.deepEqual(mergeStates(round,other),mergeStates(other,round));assert.equal(merchantOffersOf(mergeStates(round,other).data.cards.c)[0].note,'Saved on another device');
});
