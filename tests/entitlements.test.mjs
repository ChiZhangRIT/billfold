// 分类投影只用编造目录与记录：不连接银行、不读取私人数据。
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { L, classifiedPerk, coverPerk } from '../src/data/l.js';
import { useCatalog, perkGroups } from '../src/core/catalog.js';
import { blankState, normalizeCard, normalizeVoucher, normalizeUsage } from '../src/core/store.js';
import { cardEntitlements, visibleEntitlements, entitlementMode, setEntitlementSetup, ensureGoalVouchers, routedPerks } from '../src/core/entitlements.js';
import { allStatuses } from '../src/core/benefits.js';
import { setGoal, cardGoals } from '../src/core/goals.js';
const nm = s => L(s,s,s), DAY='2026-12-23';
const p = { id:'test-ent', issuer:'example', name:'Example', benefits:[
  { key:'cash',name:nm('Cash'),value:20,period:'month',enroll:true,holder:'account' },
  { key:'fn',name:nm('Certificate'),count:1,voucher:true,period:'cardYear',afterAnniv:true },
  { key:'once',name:nm('One time'),value:30,period:'once',until:'2027-02-01' },
  { key:'cohort',name:nm('Conditional'),value:10,period:'month',who:'cohort',cond:nm('Confirm eligibility') },
  { key:'primary',name:nm('Primary'),value:15,period:'month',holder:'primary' },
  { key:'receipt',name:nm('Anniversary points'),count:1,worth:100,period:'cardYear',afterAnniv:true,receipt:true,holder:'primary' },
 ], goals:[
  {key:'annual',name:nm('Annual nights'),kind:'eliteNight',period:'year',deposit:true,reward:nm('Nights')},
  {key:'earn',name:nm('Earn a night'),kind:'freeNight',period:'year',steps:[100],rewards:[nm('One night')]},
 ], perks:[
  classifiedPerk('rewards',nm('Annual nights details'),{sameAs:'goal:annual'}),
  classifiedPerk('protection',nm('Short cover'),{sameAs:'perk:2'}),
  coverPerk(nm('Long cover')),
  classifiedPerk('travel',nm('Membership (enroll)'),{key:'membership'}),
  classifiedPerk('service',nm('Roadside dispatch: no enrollment required')),
  classifiedPerk('offers',nm('Booking and member offer'),{key:'booking',parts:[{key:'discount',kind:'offers',name:nm('Discount'),enroll:false},{key:'member',kind:'travel',name:nm('Member'),enroll:true}]}),
  classifiedPerk('earning',nm('Earn bonus points')),
  classifiedPerk('redemption',nm('Redeem points')),
 ], pending:[{on:'perk:1',text:nm('Cover condition missing')},{on:'goal:earn',text:nm('Historical condition missing')}], sources:[] };
useCatalog([p]);after(()=>useCatalog());
function world(patch={}) {
 const s=blankState();s.data.cards.c=normalizeCard({id:'c',product:p.id,status:'active',openDate:'2024-06-01',...patch},'c');return s;
}
const rows = s=>cardEntitlements(s,s.data.cards.c,DAY);
test('权益目录：按性质归类，自动到账在全部里，不自动挂待办；同一事实与前后说明去重',()=>{
 const s=world(),r=rows(s);
 assert.equal(r.filter(x=>x.refs.includes('goal:annual')).length,1);
 assert.deepEqual(r.find(x=>x.key==='goal:annual').refs,['goal:annual','perk:0']);
 assert.equal(r.filter(x=>x.refs.includes('perk:1')).length,1);
 assert.deepEqual(r.find(x=>x.key==='perk:2').refs,['perk:2','perk:1']);
 assert.equal(r.find(x=>x.key==='perk:2').pending[0].en,'Cover condition missing');
 assert.equal(r.find(x=>x.key==='perk:5:discount').category,'offers');
 assert.equal(r.find(x=>x.key==='perk:5:member').category,'travel');
 assert.equal(r.find(x=>x.key==='goal:annual').progress,false);
 assert.ok(visibleEntitlements(r,'all').some(x=>x.key==='goal:annual'));
 assert.ok(!r.some(x=>x.key==='perk:6'||x.key==='perk:7'));
 assert.deepEqual(routedPerks(p,'redemption').map(x=>x.i),[7]);
 assert.equal(entitlementMode('left'),'available');assert.equal(entitlementMode('broken'),'available');
});
test('可用按到期先后；待激活、未确认资格与未收到的券不会冒充余额；登记不从旧用量推断',()=>{
 const s=world();s.data.usage.u=normalizeUsage({id:'u',card:'c',benefit:'cash',date:'2026-12-03',amount:5},'u');
 let r=rows(s),a=visibleEntitlements(r,'available');
 assert.ok(!a.some(x=>['benefit:cash','benefit:cohort','benefit:fn'].includes(x.key)));
 assert.equal(r.find(x=>x.key==='benefit:cash').setup,null);
 assert.ok(setEntitlementSetup(s,'c','benefit:cash',true,DAY,10));
 a=visibleEntitlements(rows(s),'available');assert.ok(a.some(x=>x.key==='benefit:cash'));
 assert.deepEqual(a.map(x=>x.rank),a.map(x=>x.rank).toSorted());
 assert.ok(rows(s).find(x=>x.key==='perk:3').progress);
 assert.equal(rows(s).find(x=>x.key==='perk:4').progress,false,'无须登记不显示待激活');
 assert.equal(rows(s).find(x=>x.key==='perk:5:discount').setupNeeded,false,'拆开的条目不继承另一条的激活条件');
 assert.ok(setEntitlementSetup(s,'c','perk:5:member',true,DAY,20));
 assert.equal(rows(s).find(x=>x.key==='perk:5:member').setup,true);
});
test('隐藏与 AU：全部保留说明，可用不包含隐藏或主卡专属；不建立主卡的个人记录',()=>{
 const s=world({au:true,hidden:['once']});
 assert.ok(rows(s).find(x=>x.key==='benefit:once').hidden);
 const a=visibleEntitlements(rows(s),'available');assert.ok(!a.some(x=>['benefit:once','benefit:primary'].includes(x.key)));
 assert.equal(setEntitlementSetup(s,'c','benefit:primary',true,DAY),null);
 assert.equal(ensureGoalVouchers(s,'c','earn',{name:'Night',count:1},DAY),null);
 assert.equal(s.data.cards.c.goals.length,0);
});
test('券按实际有效期可跨发放周期继续用；到期／已用的券不算可用，原记录保留',()=>{
 const s=world();s.data.vouchers.v=normalizeVoucher({id:'v',card:'c',benefit:'fn',issued:'2025-06-02',expires:'2027-01-01'},'v');
 let r=rows(s).find(x=>x.key==='benefit:fn');assert.equal(r.available,true);assert.equal(r.rank,'2027-01-01');
 s.data.vouchers.v.used=DAY;r=rows(s).find(x=>x.key==='benefit:fn');assert.equal(r.available,false);assert.equal(r.pastVouchers.length,1);
 s.data.vouchers.v.used='';s.data.vouchers.v.expires='2026-12-01';assert.equal(rows(s).find(x=>x.key==='benefit:fn').available,false);
});
test('周年积分以到账记录：原福利 key／用量不迁移为现金，不混入可用额度；首年与缺日期保留限制',()=>{
 const s=world();s.data.usage.old=normalizeUsage({id:'old',card:'c',benefit:'receipt',date:'2025-08-01',amount:1},'old');
 const before=JSON.stringify(s.data.usage),r=rows(s).find(x=>x.key==='benefit:receipt');
 assert.equal(r.type,'goal');assert.equal(r.category,'rewards');assert.equal(r.goal.got,0);
 assert.ok(!allStatuses(s,DAY).some(x=>x.status.def.key==='receipt'));
 assert.ok(setGoal(s,'c','receipt_receipt',{got:1},DAY,30));
 assert.equal(rows(s).find(x=>x.key==='benefit:receipt').goal.got,1);assert.equal(JSON.stringify(s.data.usage),before);
 const first=world({openDate:'2026-06-01'});assert.equal(rows(first).find(x=>x.key==='benefit:receipt').goal.state,'notYet');
 const shifted=world({openDate:'2026-06-01',anniv:'10-01'});assert.equal(rows(shifted).find(x=>x.key==='benefit:receipt').goal.state,'ok','沿用已有周年设置与首期计算');
 const hidden=world({hidden:['receipt']});assert.equal(rows(hidden).find(x=>x.key==='benefit:receipt').hidden,true);
 const missing=world({openDate:''});assert.equal(cardGoals(missing.data.cards.c,DAY).find(x=>x.goal.receiptKey).state,'needAnchor');
});
test('消费所得券：只建确定来源的入口，达标／到账／实际券分别记录；重复点击和同步合并使用同一 key',()=>{
 const s=world(),before=JSON.stringify(s.data.vouchers);
 const key=ensureGoalVouchers(s,'c','earn',{name:'Example night',count:1},DAY,40);
 assert.equal(key,'x_goal_earn');assert.equal(ensureGoalVouchers(s,'c','earn',{name:'Other name',count:2},DAY,41),key);
 assert.equal(s.data.cards.c.extra.length,1);assert.equal(s.data.cards.c.goals.length,0);assert.equal(JSON.stringify(s.data.vouchers),before);
 let r=rows(s).find(x=>x.def?.key===key);assert.equal(r.relatedGoal.goal.key,'earn');assert.ok(r.pending.some(x=>x.en==='Historical condition missing'));
 assert.ok(!rows(s).some(x=>x.key==='goal:earn'),'已有关联券时只显示一个入口');
 const normalized=normalizeCard(s.data.cards.c,'c');assert.equal(normalized.extra[0].goalRule,'earn');
 const s2=world({extra:[{key:'x_old',name:'Earlier certificate',count:1,period:'once',voucher:true}]});
 assert.equal(ensureGoalVouchers(s2,'c','earn',{name:'unused',count:1,linkKey:'x_old'},DAY,45),'x_old');
 assert.equal(s2.data.cards.c.extra[0].name,'Earlier certificate');assert.equal(s2.data.cards.c.extra.length,1);
 assert.equal(ensureGoalVouchers(world(),'c','earn',{name:'',count:0},DAY),null);
});
test('登记状态规范化与整卡同步兼容；关闭、已删除、无此条目都拒绝写入',()=>{
 const s=world({benefitSetup:{'benefit:cash':true,'perk:3':false,bad:'yes'},future:{keep:1}});
 assert.deepEqual(s.data.cards.c.benefitSetup,{'benefit:cash':true,'perk:3':false});
 assert.equal(setEntitlementSetup(s,'c','missing',true,DAY),null);
 s.data.cards.c.status='closed';assert.equal(setEntitlementSetup(s,'c','perk:3',true,DAY),null);
 assert.deepEqual(s.data.cards.c.future,{keep:1});
 s.data.cards.c.deleted=true;assert.deepEqual(rows(s),[]);
});


test('仅作历史引用的账户优惠不生成行，也不通过别名把过期待查说明贴到固定权益上',()=>{
 const archive={...p,perks:[
  classifiedPerk('service',nm('Standard service'),{key:'service'}),
  classifiedPerk('offers',nm('Old account campaign; enroll'),{key:'campaign',manualOffer:true,sameAs:'perk:0'}),
 ],pending:[{on:'perk:1',text:nm('Historical campaign detail')} ]};
 useCatalog([archive]);try{
  const s=world({benefitSetup:{'perk:campaign':true}}),before=JSON.stringify(s),r=rows(s);
  const service=r.find(x=>x.key==='perk:0');assert.ok(service);assert.deepEqual(service.refs,['perk:0']);assert.deepEqual(service.pending,[]);assert.equal(service.explanation,undefined);
  assert.ok(!r.some(x=>x.key==='perk:1'));assert.equal(JSON.stringify(s),before,'不清理或迁移旧的个人记录');
  assert.deepEqual(perkGroups(archive).flatMap(g=>g.items.map(x=>x.i)),[0],'已关卡说明同样不展示账户活动历史项');
 }finally{useCatalog([p]);}
});
