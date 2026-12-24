// 只检查目录结构，不把会变的金融条款钉死。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARDS } from '../src/data/catalog.js';
import { blankState, normalizeCard } from '../src/core/store.js';
import { cardEntitlements, ENTITLEMENT_CATEGORIES, routedPerks, perkLabel } from '../src/core/entitlements.js';
import { text } from '../src/core/catalog.js';
import { setLang, t } from '../src/i18n.js';
test('完整资料库的固定权益可到达，账户优惠历史项不展示；拆项不产生重复主键，文案三语齐全',()=>{
 for(const c of CARDS){
  const s=blankState(),card=normalizeCard({id:'example',product:c.id,status:'active',openDate:'2020-01-01'},'example');s.data.cards.example=card;
  const rows=cardEntitlements(s,card,'2026-12-23');assert.equal(new Set(rows.map(r=>r.key)).size,rows.length,c.id);
  assert.ok(rows.every(r=>ENTITLEMENT_CATEGORIES.includes(r.category)),c.id);
  const refs=new Set([...rows.flatMap(r=>r.refs),...routedPerks(c,'earning').map(x=>'perk:'+x.i),...routedPerks(c,'redemption').map(x=>'perk:'+x.i)]);
  for(const [i,p]of c.perks.entries()){
   assert.ok(p.kind,c.id+' perk:'+i+' 显式分类');assert.equal(refs.has('perk:'+i),p.manualOffer !== true,c.id+' perk:'+i+'：固定权益可到达，仅保留历史引用的账户优惠不投影');
   for(const lang of ['en','zh-Hans','zh-Hant-TW'])assert.ok(text(p.text,lang));
   const label=perkLabel(p.text.en);
   if(label)for(const lang of ['en','zh-Hans','zh-Hant-TW']){setLang(lang);assert.notEqual(t('ent.item.'+label),'ent.item.'+label);}
  }
 }
 setLang('zh-Hans');
});
