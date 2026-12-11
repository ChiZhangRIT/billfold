// 福利基线第一批（docs/research/benefit-baseline-evidence-2026-12-10.md）的规则，用编的卡测（useCatalog），真实资料以后照官网改了这里不跟着坏：
// 发卡行旅行网站上只对某几种旅行的倍数（portalFor：预付酒店 5x、预付租车 2x）不把整个网站、租车和其他旅行都算成 5x；
// 改版那天（from）以前不出现新福利、那天起才有；以后才生效的限制不提前用；以前记的用量不丢、不套现在的额度。
// 「不连带改别的卡共用的文案」不在这里测：真实资料里哪几张卡共用一句说明，以后核对时可能各自改成自己的，钉住它会卡住后台核对（执行器不改测试）
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeCard, normalizeState, normalizeRecord } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';
import { bestCards, ruleFor } from '../src/core/earn.js';
import { benefitDefs, versionOn, cardStatuses, endedStatuses, strayUses, addUse, usesOf, usedInYear, historyPage, usableOn, priorOn } from '../src/core/benefits.js';

const nm = en => L(en, en, en);
const P = (id, earn, benefits = [], f = {}) => ({ id, issuer: 'amex', name: `Example ${id} Card`, short: id, network: 'amex', kind: 'personal', fee: 0, program: 'mr',
  face: ['#222222', '#444444'], earn, benefits, perks: [], sources: [], verified: '', asOf: '2026-06', ...f });
const FAKE = [
  // 像 Gold：旅行网站上预付酒店 5x、预付租车 2x，别的旅行 2x；直接向航空公司或经旅行网站订的机票 3x
  P('t-gold', [
    { key: 'h5', rate: 5, cats: ['portal'], portal: true, portalFor: ['hotels'], note: nm('Prepaid hotels via the portal') },
    { key: 'car2', rate: 2, cats: ['portal'], portal: true, portalFor: ['carRental'], note: nm('Prepaid car rentals via the portal') },
    { key: 'other2', rate: 2, cats: ['portal'], portal: true, note: nm('Other travel via the portal') },
    { rate: 3, cats: ['flights'] }, { rate: 1, cats: ['other'] },
  ]),
  // 像个人 Platinum：改版那天起的新福利；酒店额度到 2026 年底一条、2027 年起另一条（加了两晚的要求）；旧的不倒填
  P('t-plat', [{ rate: 1, cats: ['other'] }], [
    { key: 'newq', name: nm('New quarterly'), value: 100, period: 'quarter', from: '2025-09-18' },
    { key: 'hotel', name: nm('Hotel'), value: 300, period: 'half', from: '2025-09-18', until: '2026-12-31', prior: true, note: nm('Hotel, FHR 2+ nights from 2027') },
    { key: 'hotel', name: nm('Hotel'), value: 300, period: 'half', from: '2027-01-01', note: nm('Hotel, 2+ nights') },
  ]),
];
useCatalog(FAKE);
after(() => useCatalog());

const DAY = '2026-12-10';
const wallet = () => normalizeState({ app: 'billfold', v: 2, data: { cards: { c_gold: normalizeRecord('cards', { id: 'c_gold', product: 't-gold', status: 'active', updatedAt: 1 }) } } });
const gold = (cat) => bestCards(wallet(), cat, DAY).find(r => r.card.id === 'c_gold');

test('发卡行旅行网站上只对酒店的 5x：酒店下面写「在指定渠道订可得 5x」（直接订按基础倍数）；租车只写 2x；整个旅行网站不算成 5x，写「满足条件可得」；其他旅行、机票照旧', () => {
  const hotels = gold('hotels');
  assert.equal(hotels.rate, 1, '直接在酒店官网订：不是旅行网站，按基础倍数');
  assert.deepEqual(hotels.channels.map(c => c.rate), [5], '只写酒店那条，不另写「其他旅行 2x」');
  const hilton = gold('hilton');
  assert.deepEqual(hilton.channels.map(c => c.rate), [5], '希尔顿是酒店的下级：一样');
  const car = gold('carRental');
  assert.equal(car.rate, 1);
  assert.deepEqual(car.channels.map(c => c.rate), [2], '租车：只有预付租车的 2x，不会拿到酒店的 5x，也不重复写其他旅行的 2x');
  const portal = gold('portal');
  assert.equal(portal.rate, 2, '旅行网站这一类不知道订的是什么：按其他旅行的 2x 排，不按 5x');
  assert.deepEqual(portal.maybe.map(m => [m.why, m.rate]), [['cond', 5]], '预付酒店 5x 写「满足条件可得」');
  const travel = gold('travel');
  assert.deepEqual(travel.channels.map(c => c.rate), [2], '旅行（没说是哪种）：只写其他旅行的 2x');
  assert.equal(gold('flights').rate, 3, '机票照旧');
  assert.equal(ruleFor(FAKE[0], 'portal').rate, 2);
});

test('改版那天以前不出现新福利，那天起才有；2027 年才生效的条件 2026 年不用，2027 年起换成新的那一条；以前记的用量照样在、不套现在的额度', () => {
  const s = blankState();
  s.data.cards.c_plat = normalizeCard({ createdAt: 1, updatedAt: 1, status: 'active', product: 't-plat', openDate: '2023-03-01' }, 'c_plat');
  const card = s.data.cards.c_plat;
  const keys = day => cardStatuses(s, card, day).map(x => x.def.key);
  assert.deepEqual(keys('2025-09-17'), [], '2025-09-17：新福利、新的酒店额度都还没有');
  assert.deepEqual(keys('2025-09-18').sort(), ['hotel', 'newq']);
  const hotel = benefitDefs(card).find(d => d.key === 'hotel');
  assert.equal(versionOn(hotel, '2026-12-31').note.en, 'Hotel, FHR 2+ nights from 2027', '2026 年：说的是「2027 年起」，还没生效');
  assert.equal(versionOn(hotel, '2027-01-01').note.en, 'Hotel, 2+ nights', '2027 年起换成新的那一条');
  assert.equal(versionOn(hotel, '2025-09-17'), null, '改版以前的额度不倒填');
  // 改版以前记的一笔（那时也有酒店额度，旧条款没核实：prior）：不算进新版本的哪一期、不套现在的 $300，但照样留着、算进那一年的回报；
  // 「不在任何一期里」写的是「早于资料库写的条款」，不是「那天不在生效期间、日期填错了」
  addUse(s, { card: 'c_plat', benefit: 'hotel', date: '2025-03-10', amount: 200 }, 2);
  assert.deepEqual(strayUses(s, card, hotel, DAY).map(x => [x.use.date, x.why]), [['2025-03-10', 'prior']]);
  assert.equal(usedInYear(s, card, 2025), 200, '算进 2025 年的回报');
  assert.ok(historyPage(s, card, hotel, DAY, 50).rows.every(p => p.uses.every(u => u.date !== '2025-03-10')), '不算进哪一期');
  assert.deepEqual([usableOn(card, hotel, '2025-03-10'), priorOn(hotel, '2025-03-10'), priorOn(hotel, '2025-09-18')], [false, true, false], '那天以前记不进哪一期（页面说旧条款没核实）');
  // 以前真的没有的（新福利，没写 prior）：改版以前的一笔照旧是「那天不在生效期间」
  addUse(s, { card: 'c_plat', benefit: 'newq', date: '2025-08-01', amount: 50 }, 3);
  const newq = benefitDefs(card).find(d => d.key === 'newq');
  assert.deepEqual(strayUses(s, card, newq, DAY).map(x => x.why), ['off']);
});

test('做过产品变更的卡：升级成它以前的日子不算「以前也有」（那时是别的卡，说那天没有这项福利）；在改版以前就换走了的，这一项照样在「已结束的福利」里、以前记的照样算进回报', () => {
  useCatalog([...FAKE, P('t-other', [{ rate: 1, cats: ['other'] }])]);
  try {
    const s = blankState();
    const put = (id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: 1, updatedAt: 1, status: 'active', ...rec }, id));
    // 2026-03-01 从别的卡升级成它：2025-11-01 那时还是别的卡
    put('c_up', { product: 't-plat', openDate: '2023-03-01', changes: [{ key: 'pc_1', date: '2026-03-01', from: 't-other', fromName: 'Other', note: '' }] });
    addUse(s, { card: 'c_up', benefit: 'hotel', date: '2025-11-01', amount: 100 }, 2);
    const up = s.data.cards.c_up, upHotel = benefitDefs(up).find(d => d.key === 'hotel');
    assert.deepEqual(strayUses(s, up, upHotel, DAY).map(x => x.why), ['off'], '升级以前：那天没有这项福利（不是「早于资料库写的条款」）');
    assert.equal(priorOn(upHotel, '2025-11-01'), false);
    // 2025-06-01（改版以前）就从它降级成别的卡：酒店额度还在「已结束的福利」里（到降级前一天），以前记的一笔写「早于资料库写的条款」、算进那一年
    put('c_down', { product: 't-other', openDate: '2022-03-01', changes: [{ key: 'pc_2', date: '2025-06-01', from: 't-plat', fromName: 'Plat', note: '' }] });
    addUse(s, { card: 'c_down', benefit: 'hotel', date: '2024-03-10', amount: 200 }, 3);
    const down = s.data.cards.c_down, downHotel = benefitDefs(down).find(d => d.key === 'hotel');
    assert.ok(downHotel, '这一项还在');
    assert.deepEqual(endedStatuses(s, down, DAY).filter(x => x.def.key === 'hotel').map(x => x.ends), ['2025-05-31']);
    assert.deepEqual(strayUses(s, down, downHotel, DAY).map(x => [x.use.date, x.why]), [['2024-03-10', 'prior']]);
    assert.equal(usedInYear(s, down, 2024), 200);
    assert.equal(versionOn(downHotel, '2024-03-10'), null, '旧条款没核实：那天不按现在的额度算');
    assert.ok(!benefitDefs(down).some(d => d.key === 'newq'), '改版以前就没有的新福利：降级以前的卡上也没有');
  } finally { useCatalog(FAKE); }
});
