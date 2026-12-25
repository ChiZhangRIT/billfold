// @ts-check
// 内置资料：Bank of America、Wells Fargo、U.S. Bank、Discover、Apple 和别的发卡行的卡（格式见 docs/CATALOG.md）。
// 凭 2026 年 6 月以前的知识写，还没联网核对（verified 都是 ''）；额度、重置方式拿不准的没进 benefits，写在 tips 里等核对；
// 拿不准是不是最新的（U.S. Bank 几张卡、BoA 的两张 Premium、Capital One 收购后的 Discover），asOf 写得早一些。
// 自选类别（Customized Cash 的 3%、Cash+ 的 5% 和 2%）、每季度轮换的类别（Discover it 的 5%）写成 pick（cats 是空的）：资料里不知道
// 用户选了哪个、这一季是什么，由用户在卡片页按期填（core/earn.js），没填的不算——写死成高倍数会让「用哪张卡」在每个能选的类别都推荐这张卡。
// 只在发卡行旅行网站订才有的倍数写 cats: ['portal'] + portal: true（和 cards-citi-capone.js 一样），不挂在 hotels、carRental 上。
import { L, classifiedPerk, statusPerk, coverPerk } from './l.js';

// 几张卡共用的字（整句抄来抄去容易改漏一张）
// BofA Rewards（以前叫 Preferred Rewards）的加成看的是用户在 BoA / Merrill 存了多少，资料里定不了：只写提示，用户在卡上填 boost，「用哪张卡」按它算
const PREFERRED = L(
  'BofA Rewards tiers (Member / Preferred Plus / Preferred Honors / Premier) add 10% / 25% / 50% / 75% to this card\'s rewards. Enter your actual boost when editing this card.',
  'BofA Rewards 的 Member／Preferred Plus／Preferred Honors／Premier 四档，分别给这张卡的奖励加成 10%／25%／50%／75%。在编辑里填自己实际的加成。',
  'BofA Rewards 的 Member／Preferred Plus／Preferred Honors／Premier 四級，分別為這張卡的回饋加成 10%／25%／50%／75%。在編輯裡填自己實際的加成。');
const PREFERRED_BIZ = L(
  'Preferred Rewards for Business members earn 25% / 50% / 75% more (Gold / Platinum / Platinum Honors: a 3-month average combined balance of $20k / $50k / $100k+ in Bank of America business deposit and Merrill business investment accounts). Enter 25 / 50 / 75 as the boost when editing this card.',
  'Preferred Rewards for Business 会员多拿 25% / 50% / 75%（Gold / Platinum / Platinum Honors：BoA 商业存款账户和 Merrill 商业投资账户的合计余额三个月平均 $2 万 / $5 万 / $10 万以上）。在编辑里把加成填成 25 / 50 / 75。',
  'Preferred Rewards for Business 會員多拿 25% / 50% / 75%（Gold / Platinum / Platinum Honors：BoA 商業存款帳戶和 Merrill 商業投資帳戶的合計餘額三個月平均 $2 萬 / $5 萬 / $10 萬以上）。在編輯裡把加成填成 25 / 50 / 75。');
// 不计入 5/24 是 core 按 kind: 'business' 算的；这里只是告诉用户为什么
const BIZ_524 = L(
  'Bank of America business cards do not show up on your personal credit report, so they do not count toward Chase 5/24 (applying is still a hard pull).',
  'Bank of America 的商业卡不上个人信用报告，不计入 Chase 5/24（申请时照样有一次硬查询）。',
  'Bank of America 的商務卡不會出現在個人信用報告上，不計入 Chase 5/24（申請時照樣有一次硬查詢）。');
const BOA_POINTS = L(
  'Points are worth 1¢ each as cash back (statement credit, or a deposit into a Bank of America or Merrill account) or toward travel; there are no transfer partners. Points do not expire while the account is open.',
  '积分每点 1 美分：返现（抵账单，或存进 BoA、Merrill 账户）或订旅行都一样；没有转点伙伴。账户开着积分就不过期。',
  '點數每點 1 美分：換現金回饋（折抵帳單，或存進 BoA、Merrill 帳戶）或訂旅遊都一樣；沒有轉點夥伴。帳戶沒停點數就不會過期。');
const BOA_PREMIUM_BOOST = L(
  'At the BofA Rewards Premier tier (75%): 3.5x on travel and dining and 2.625x on everything else, at 1¢ a point.',
  'BofA Rewards Premier（75%）时：旅行和餐饮 3.5x，其他 2.625x，每点 1 美分。',
  'BofA Rewards Premier（75%）時：旅遊和餐飲 3.5x，其他 2.625x，每點 1 美分。');
const BOA_DOWNGRADE = L(
  'To drop the annual fee you can usually product change to a no-fee Bank of America card (Travel Rewards, Unlimited Cash, Customized Cash) and keep the account history.',
  '不想付年费时一般能转成 BoA 的无年费卡（Travel Rewards、Unlimited Cash、Customized Cash），账龄保留。',
  '不想付年費時通常能轉成 BoA 的免年費卡（Travel Rewards、Unlimited Cash、Customized Cash），帳齡保留。');
const ALL_PURCHASES = L('All purchases, no cap', '所有消费，不封顶', '所有消費，無上限');
const NO_FTF = L('No foreign transaction fees', '没有外币交易手续费', '沒有海外交易手續費');
const FTF3 = L('3% foreign transaction fee: use another card abroad.', '有 3% 外币交易手续费：出国刷别的卡。', '有 3% 海外交易手續費：出國改刷別張卡。');
const TRIP = L('Trip cancellation / interruption, trip delay, baggage delay and lost luggage protection', '行程取消 / 中断、行程延误、行李延误、行李丢失的保险', '行程取消 / 中斷、行程延誤、行李延誤、行李遺失的保險');
const CELL_600 = L('Cell phone protection up to $600 per claim ($25 deductible) when you pay your monthly phone bill with the card',
  '手机保险：用这张卡付每月话费，手机损坏、被盗每次最多赔 $600（自付 $25）',
  '手機保險：用這張卡付每月電信費，手機損壞、失竊每次最多賠 $600（自付額 $25）');
const USB_PORTAL = L('Prepaid hotels and car rentals booked directly in the Altitude Rewards Center', '在 U.S. Bank 的 Altitude Rewards Center 预付订的酒店、租车', '在 U.S. Bank 的 Altitude Rewards Center 預付訂的飯店、租車');
const USB_POINTS = L('Points are worth 1¢ each toward travel, cash back or gift cards; there are no transfer partners.',
  '积分每点 1 美分：订旅行、返现、换礼品卡都一样；没有转点伙伴。',
  '點數每點 1 美分：訂旅遊、換現金回饋、換禮品卡都一樣；沒有轉點夥伴。');
// Capital One 2025 年 5 月收购了 Discover：以后卡的条款、发卡方都可能跟着改
const CAPONE = L('Capital One completed its acquisition of Discover in May 2025; card terms may change (to be confirmed).',
  'Capital One 已在 2025 年 5 月完成收购 Discover，卡的条款可能会变，待确认。',
  'Capital One 已在 2025 年 5 月完成收購 Discover，卡片條款可能會變，待確認。');
// Global Entry 每张卡各写一条（额度各家改的时间不一样，核对时只改那一张）；名字和 note 里不写金额，所以能共用
const GE_NAME = L('Global Entry / TSA PreCheck credit', 'Global Entry / TSA PreCheck 额度', 'Global Entry / TSA PreCheck 額度');
const GE_NOTE = L('Pay the Global Entry or TSA PreCheck application fee with the card and get it back, once every 4 years.',
  '每 4 年一次：用这张卡付 Global Entry 或 TSA PreCheck 的申请费，返还申请费。',
  '每 4 年一次：用這張卡付 Global Entry 或 TSA PreCheck 的申請費，回饋申請費。');

/** @type {readonly import('./catalog.js').Product[]} */
export const CARDS = Object.freeze([
  // ---------- Bank of America ----------
  {
    id: 'boa-customized-cash',
    issuer: 'boa',
    name: 'Bank of America Customized Cash Rewards Credit Card',
    short: 'Customized Cash',
    nick: L('BoA CCR', '美银 CCR', '美銀 CCR'),
    // 2017–2021 年的名字 Bank of America Cash Rewards 先不写：现在的认卡规则里它只剩一个 cash（Cash+ 的 + 也被去掉），
    // 两张卡会互相认错（U.S. Bank Cash+ 被认成这张）。core/catalog.js 把 + 读成 plus 以后可以加回来
    formerly: ['BankAmericard Cash Rewards'],
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'cash',
    face: ['#c8203a', '#6e0e1d'],
    // 3% 自选类别写成 pick：选了一直算到改（keep），每个自然月能改一次；和 2% 共用每季度 $2,500 的上限（limit.key 一样）。
    // 六个能选的一个对一个：「加油和电动车充电」是一类（also：选加油电动车充电也算）；「网购」含有线电视、网费、话费、流媒体；「家装和家居用品」含家具店（also）
    earn: [
      { key: 'choice3', rate: 3, cats: [], pick: { kind: 'choice', per: 'month', n: 1, keep: true, from: ['gas', 'online', 'dining', 'travel', 'drugstores', 'homeImprovement'],
        also: { gas: ['ev'], online: ['phone', 'streaming'], homeImprovement: ['furniture'] } },
        limit: { key: 'ccr', usd: 2500, per: 'quarter' },
        note: L('The one category you choose (you can change it once a month)', '自选的一个类别（每个自然月能改一次）', '自選的一個類別（每個月能改一次）'),
        cap: L('First $2,500 each quarter, shared with the 2% grocery and wholesale club purchases; 1% after that', '和 2% 的超市、会员店合计每季度 $2,500 以内，超过的 1%', '和 2% 的超市、會員制量販店合計每季 $2,500 以內，超過的 1%') },
      {
        rate: 2, cats: ['groceries', 'wholesale'],
        note: L("Grocery stores and wholesale clubs (Costco, Sam's Club, BJ's)", "超市和会员店（Costco、Sam's Club、BJ's）", "超市和會員制量販店（Costco、Sam's Club、BJ's）"),
        key: 'grocery2', limit: { key: 'ccr', usd: 2500, per: 'quarter' }, cap: L('First $2,500 each quarter, shared with the 3% choice category; 1% after that', '和 3% 自选类别合计每季度 $2,500 以内，超过的 1%', '和 3% 自選類別合計每季 $2,500 以內，超過的 1%'),
      },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      ],
    tips: [
      L('3% in one category you choose: gas & EV charging, online shopping (including cable, internet, phone plans and streaming), dining, travel, drugstores & pharmacies, or home improvement & furnishings. You can change it once each calendar month; it shares the $2,500 quarterly cap with the 2%.',
        '3% 自选一个类别：加油和电动车充电、网购（含有线电视、网费、话费、流媒体）、餐饮、旅行、药店、家装和家居用品。每个自然月能改一次；和 2% 合计每季度 $2,500 封顶。',
        '3% 自選一個類別：加油和電動車充電、網購（含有線電視、網路、電信費、串流影音）、餐飲、旅遊、藥局、居家修繕與家具。每個月能改一次；和 2% 合計每季 $2,500 封頂。'),
      L('With Preferred Rewards Platinum Honors (75%): 5.25% in the choice category, 3.5% at grocery stores and wholesale clubs, 1.75% on everything else.',
        '有 Preferred Rewards Platinum Honors（75%）时：自选类别 5.25%，超市和会员店 3.5%，其他 1.75%。',
        '有 Preferred Rewards Platinum Honors（75%）時：自選類別 5.25%，超市和會員制量販店 3.5%，其他 1.75%。'),
      PREFERRED,
      FTF3,
    ],
    sources: ['https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/'],
    asOf: '2026-06',
  },
  {
    id: 'boa-unlimited-cash',
    issuer: 'boa',
    name: 'Bank of America Unlimited Cash Rewards Credit Card',
    short: 'Unlimited Cash',
    nick: L('BoA Unlimited Cash', '美银 Unlimited Cash', '美銀 Unlimited Cash'),
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'cash',
    face: ['#6b7079', '#2b2e33'],
    earn: [
      { rate: 1.5, cats: ['other'], note: ALL_PURCHASES },
    ],
    benefits: [],
    perks: [
      ],
    tips: [
      L('With Preferred Rewards Platinum Honors (75%) this is 2.625% on everything, one of the highest flat rates around.',
        '有 Preferred Rewards Platinum Honors（75%）时所有消费 2.625%，是最高的固定比例返现之一。',
        '有 Preferred Rewards Platinum Honors（75%）時所有消費 2.625%，是最高的固定比例現金回饋之一。'),
      PREFERRED,
      FTF3,
    ],
    sources: ['https://www.bankofamerica.com/credit-cards/products/unlimited-cash-back-credit-card/'],
    asOf: '2026-06',
  },
  {
    id: 'boa-travel-rewards',
    issuer: 'boa',
    name: 'Bank of America Travel Rewards Credit Card',
    short: 'Travel Rewards',
    bank: 'Bank of America, N.A.',
    nick: L('BoA Travel Rewards', '美银 Travel Rewards', '美銀 Travel Rewards'),
    formerly: ['BankAmericard Travel Rewards'],
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'boa',
    face: ['#1f64b3', '#0c3264'],
    earn: [
      { rate: 1.5, cats: ['other'], note: ALL_PURCHASES, src: ["https://secure.bankofamerica.com/apply-now-services/credit-cards/rest/get-disclosures/v1/usa/show-in-browser?cId=4079331&isMobile=true&locale=en_US&poCd=U4"] },
      { rate: 3, cats: ['portal'], portal: true, note: L("Net purchases through the Bank of America Travel Center: 1.5 base + 1.5 bonus points per $1, with no bonus-points cap.", "通过 Bank of America Travel Center 的净消费：每美元 1.5 基础点加 1.5 奖励点，奖励点无上限。", "透過 Bank of America Travel Center 的淨消費：每美元 1.5 基本點加 1.5 額外點數，額外點數無上限。"), src: ["https://secure.bankofamerica.com/apply-now-services/credit-cards/rest/get-disclosures/v1/usa/show-in-browser?cId=4079331&isMobile=true&locale=en_US&poCd=U4"] },
    ],
    benefits: [],
    perks: [
      classifiedPerk("service", NO_FTF),
      classifiedPerk("redemption", L('Travel/dining credits start at 2,500 points at 1¢ each, for the most recent 2,500 qualifying purchases within 12 months. Cash starts at 2,500 points at 0.6¢; gift cards start at 3,125 points with varying values. Points do not expire while open with active charging privileges; voluntary closure or closure for inactivity allows 90 days to redeem; other bank closures forfeit points immediately.',
        '旅行、餐饮抵账每点 1 美分，2,500 点起，限过去 12 个月最近 2,500 笔合格消费；现金每点 0.6 美分，2,500 点起；礼卡 3,125 点起、价值不一。账户开放且可消费时不过期；主动关闭或银行因不活跃关闭后有 90 天兑换，银行因其他原因关闭则立即失去积分。',
        '旅遊、餐飲折抵帳單每點 1 美分，2,500 點起，限過去 12 個月最近 2,500 筆合格消費；現金每點 0.6 美分，2,500 點起；禮卡 3,125 點起、價值不一。帳戶開放且可消費時不會過期；主動關閉或銀行因不活躍關閉後有 90 天兌換，銀行因其他原因關閉則立即失去點數。')),
      coverPerk(L("The $0 Liability Guarantee covers unauthorized transactions; notify the bank immediately. Prompt reporting, verification and dollar limits may apply.", "零责任保障涵盖未经授权交易；应立即通知银行，须及时报告并可能有核验及金额限制。", "零責任保障涵蓋未經授權交易；應立即通知銀行，須及時通報並可能有核驗及金額限制。")),
    ],
    pending: [{ on: 'earn:0', text: L("BofA Rewards now publishes 10% / 25% / 50% / 75% tier bonuses. Legacy Preferred Rewards members may have an extended benefit; its duration and eligibility require confirmation in the bank account.", "BofA Rewards 现公布 10% / 25% / 50% / 75% 分级加成；原 Preferred Rewards 会员可能保留延续权益，期限和资格须在银行账户中确认。", "BofA Rewards 現公布 10% / 25% / 50% / 75% 分級加成；原 Preferred Rewards 會員可能保留延續權益，期限和資格須在銀行帳戶中確認。") }],
    tips: [
      L('With Preferred Rewards Platinum Honors (75%) this is 2.625x on everything.', '有 Preferred Rewards Platinum Honors（75%）时所有消费 2.625x。', '有 Preferred Rewards Platinum Honors（75%）時所有消費 2.625x。'),
      PREFERRED,
      L("BofA Rewards publishes Member / Preferred Plus / Preferred Honors / Premier bonuses of 10% / 25% / 50% / 75%. Previously enrolled Preferred Rewards members may receive an extended card benefit; confirm the applicable boost with the bank before changing it.", "BofA Rewards 公布 Member / Preferred Plus / Preferred Honors / Premier 加成为 10% / 25% / 50% / 75%。原 Preferred Rewards 会员可能有延续卡片权益；更改加成前请向银行确认适用比例。", "BofA Rewards 公布 Member / Preferred Plus / Preferred Honors / Premier 加成為 10% / 25% / 50% / 75%。原 Preferred Rewards 會員可能有延續卡片權益；變更加成前請向銀行確認適用比例。"),
    ],
    changes: [{ date: '2026-12-10', what: L("Confirmed uncapped 3x Travel Center earning and cash/gift-card redemptions; BofA Rewards tier bonuses are published separately from legacy extensions.", "确认 Travel Center 无上限 3 倍点数及现金、礼卡兑换；BofA Rewards 分级加成与旧会员延续权益须分开看。", "確認 Travel Center 無上限 3 倍點數及現金、禮卡兌換；BofA Rewards 分級加成與舊會員延續權益須分開看。") }],
    sources: ["https://secure.bankofamerica.com/apply-now-services/credit-cards/rest/get-disclosures/v1/usa/show-in-browser?cId=4079331&isMobile=true&locale=en_US&poCd=U4", "https://www.bankofamerica.com/bofa-rewards/increasing-bofa-rewards-with-credit-cards/", "https://www.privatebank.bankofamerica.com/bofa-rewards.html", 'https://www.bankofamerica.com/credit-cards/products/travel-rewards-credit-card/'],
    asOf: '2026-12',
  },
  {
    id: 'boa-premium-rewards',
    issuer: 'boa',
    name: 'Bank of America Premium Rewards Credit Card',
    short: 'Premium Rewards',
    nick: L('BoA PR', '美银 Premium Rewards（PR）', '美銀 Premium Rewards（PR）'),
    network: 'visa',
    kind: 'personal',
    fee: 95,
    program: 'boa',
    face: ['#1e2c50', '#0b1328'],
    earn: [
      { rate: 2, cats: ['travel', 'dining'], note: L('Travel and dining', '旅行和餐饮', '旅遊和餐飲') },
      { rate: 1.5, cats: ['other'] },
    ],
    benefits: [
      {
        key: 'airline', name: L('Airline incidental credit', '航空杂费额度', '航空雜費額度'), value: 100, period: 'year',
        note: L('Up to $100 back each calendar year on airline incidentals with any airline: seat upgrades, checked bags, in-flight purchases, lounge fees. Airfare itself does not count.',
          '每个自然年最多 $100：任何航空公司的杂费（选座 / 升舱、托运行李、机上消费、休息室费用）返还，不用先选航空公司；机票本身不算。',
          '每個日曆年最多 $100：任何航空公司的雜費（選位 / 升等、託運行李、機上消費、貴賓室費用）回饋，不用先選航空公司；機票本身不算。'),
      },
      { key: 'ge', name: GE_NAME, value: 100, period: '4y', note: GE_NOTE },
    ],
    perks: [
      coverPerk(TRIP),
      classifiedPerk("service", NO_FTF),
    ],
    tips: [BOA_PREMIUM_BOOST, PREFERRED, BOA_POINTS, BOA_DOWNGRADE,],
    // 待确认：会影响现在怎么用的缺口，卡片页写在对应项目旁边
    pending: [
      { on: 'benefit:ge', text: L("Global Entry now costs $120; whether this card’s credit rose too",
        "Global Entry 申请费现在是 $120，这张卡的报销是否也调到 $120",
        "Global Entry 申請費現在是 $120，這張卡的報銷是否也調到 $120") },
    ],
    sources: ['https://www.bankofamerica.com/credit-cards/products/premium-rewards-credit-card/'],
    asOf: '2025-12',
  },
  {
    id: 'boa-premium-rewards-elite',
    issuer: 'boa',
    name: 'Bank of America Premium Rewards Elite Credit Card',
    short: 'Premium Rewards Elite',
    nick: L('BoA PRE', '美银 Premium Rewards Elite（PRE）', '美銀 Premium Rewards Elite（PRE）'),
    network: 'visa',
    kind: 'personal',
    fee: 550,
    program: 'boa',
    face: ['#4a4d53', '#16171a'],
    earn: [
      { rate: 2, cats: ['travel', 'dining'], note: L('Travel and dining', '旅行和餐饮', '旅遊和餐飲') },
      { rate: 1.5, cats: ['other'] },
    ],
    benefits: [
      {
        key: 'airline', name: L('Airline incidental credit', '航空杂费额度', '航空雜費額度'), value: 300, period: 'year',
        note: L('Up to $300 back each calendar year on airline incidentals with any airline: seat upgrades, checked bags, in-flight purchases, lounge fees. Airfare itself does not count.',
          '每个自然年最多 $300：任何航空公司的杂费（选座 / 升舱、托运行李、机上消费、休息室费用）返还，不用先选航空公司；机票本身不算。',
          '每個日曆年最多 $300：任何航空公司的雜費（選位 / 升等、託運行李、機上消費、貴賓室費用）回饋，不用先選航空公司；機票本身不算。'),
      },
      {
        key: 'lifestyle', name: L('Lifestyle credit', '生活消费额度', '生活消費額度'), value: 150, period: 'year',
        note: L('Up to $150 back each calendar year on video streaming, food delivery, fitness subscriptions and rideshare.',
          '每个自然年最多 $150：视频流媒体、外卖、健身订阅、网约车（Uber、Lyft）这几类消费返还。',
          '每個日曆年最多 $150：影音串流、外送、健身訂閱、叫車服務（Uber、Lyft）這幾類消費回饋。'),
      },
      { key: 'ge', name: GE_NAME, value: 100, period: '4y', note: GE_NOTE },
    ],
    perks: [
      classifiedPerk("travel", L('Priority Pass Select airport lounge membership', 'Priority Pass Select 机场休息室会籍', 'Priority Pass Select 機場貴賓室會籍')),
      classifiedPerk("redemption", L('20% off airfare when you pay with points through the Bank of America Travel Center', '在 Bank of America Travel Center 用积分订机票省 20%', '在 Bank of America Travel Center 用點數訂機票省 20%')),
      coverPerk(TRIP),
      classifiedPerk("service", NO_FTF),
    ],
    tips: [BOA_PREMIUM_BOOST, PREFERRED, BOA_POINTS, BOA_DOWNGRADE,],
    // 待确认：会影响现在怎么用的缺口，卡片页写在对应项目旁边
    pending: [
      { on: 'benefit:ge', text: L("Global Entry now costs $120; whether this card’s credit rose too",
        "Global Entry 申请费现在是 $120，这张卡的报销是否也调到 $120",
        "Global Entry 申請費現在是 $120，這張卡的報銷是否也調到 $120") },
    ],
    sources: ['https://www.bankofamerica.com/credit-cards/products/premium-rewards-elite-credit-card/'],
    asOf: '2025-12',
  },
  {
    id: 'boa-business-unlimited-cash',
    issuer: 'boa',
    name: 'Bank of America Business Advantage Unlimited Cash Rewards Mastercard Credit Card',
    aliases: ['Bank of America Business Advantage Unlimited Cash Rewards Mastercard'],
    short: 'Business Unlimited Cash',
    nick: L('BoA Business Unlimited Cash', '美银商业卡 Unlimited Cash', '美銀商務卡 Unlimited Cash'),
    network: 'mastercard',
    kind: 'business',
    fee: 0,
    program: 'cash',
    face: ['#2f3742', '#11151b'],
    earn: [
      { rate: 1.5, cats: ['other'], note: ALL_PURCHASES, cap: L("No annual rewards cap.", "返现无年度上限。", "現金回饋無年度上限。"), src: ["https://business.bankofamerica.com/en/credit-cards/business-advantage-unlimited-cash-rewards"] },
    ],
    benefits: [],
    perks: [
      classifiedPerk("redemption", L("Redeem cash rewards as an eligible Bank of America account deposit, statement credit or mailed check; rewards do not expire while the account is open.", "返现可存入合格美银账户、抵账单或邮寄支票；账户开着时返现不过期。", "現金回饋可存入合格美銀帳戶、折抵帳單或郵寄支票；帳戶未停時回饋不會過期。")),
      classifiedPerk("service", L("Employee cards have no additional cost.", "员工卡不另收费。", "員工卡不另收費。")),
      coverPerk(L("Travel accident insurance up to $100,000; coverage terms and exclusions apply.", "旅行意外保险最高 $100,000，须符合承保条件及除外条款。", "旅遊意外保險最高 $100,000，須符合承保條件及除外條款。")),
      coverPerk(L("Auto rental insurance; eligible rentals and coverage are subject to the card benefit terms.", "租车保险：合格租车及承保范围以卡片权益条款为准。", "租車保險：合格租車及承保範圍以卡片權益條款為準。")),
      classifiedPerk("service", L("Travel and emergency assistance includes emergency ticket replacement, lost luggage assistance, and legal and medical referrals.", "旅行及紧急援助含紧急补票、行李遗失协助，以及法律和医疗转介。", "旅遊及緊急協助含緊急補票、行李遺失協助，以及法律和醫療轉介。")),
      coverPerk(L("Purchase security covers certain purchases against loss, damage, theft or fire; restrictions apply.", "购物保障适用于部分商品的遗失、损坏、盗窃或火灾，有限制条件。", "購物保障適用於部分商品的遺失、損壞、遭竊或火災，有限制條件。")),
      coverPerk(L("Extended warranty coverage is available on eligible purchases, subject to the benefit terms.", "合格购物可享延长保修，须符合权益条款。", "合格購物可享延長保固，須符合權益條款。")),
      coverPerk(L("Zero liability protection for unauthorized transactions, subject to the card terms.", "未经授权交易享零责任保障，须符合卡片条款。", "未經授權交易享零責任保障，須符合卡片條款。")),
    ],
    pending: [{ on: 'perks', text: L("Product summaries confirm these protections; the current card-specific insurance guide, exclusions and claim conditions still need confirmation.", "产品简介确认有这些保障；当前适用于本卡的完整保险说明、除外条件和理赔条件仍待确认。", "產品簡介確認有這些保障；目前適用於本卡的完整保險說明、除外條件和理賠條件仍待確認。") }],
    tips: [
      L('With Preferred Rewards for Business Platinum Honors (75%) this is 2.625% on everything.',
        '有 Preferred Rewards for Business Platinum Honors（75%）时所有消费 2.625%。',
        '有 Preferred Rewards for Business Platinum Honors（75%）時所有消費 2.625%。'),
      PREFERRED_BIZ,
      L("Preferred Rewards for Business also requires an active, eligible Bank of America business checking account and enrollment. The published Platinum Honors illustration is 2.62%; the base rate and 75% bonus are unchanged.", "Preferred Rewards for Business 还要求有效的合格美银商业支票账户并登记；官网 Platinum Honors 示例显示 2.62%，基础比例与 75% 加成不变。", "Preferred Rewards for Business 還要求有效的合格美銀商業支票帳戶並登錄；官網 Platinum Honors 範例顯示 2.62%，基本比例與 75% 加成不變。"),
      BIZ_524,
    ],
    changes: [{ date: '2026-12-10', what: L("Added published employee-card, travel and purchase protections and cash redemption options.", "补充官网列出的员工卡、旅行及购物保障和返现兑换方式。", "補充官網列出的員工卡、旅遊及購物保障和現金回饋兌換方式。") }],
    sources: ["https://business.bankofamerica.com/en/credit-cards/business-advantage-unlimited-cash-rewards", "https://secure.bankofamerica.com/content/pdf/CCI_01_21_2467_B_Small_Business_MC_Standard_GTB_048883.pdf", 'https://www.bankofamerica.com/smallbusiness/credit-cards/products/unlimited-cash-back-business-credit-card/'],
    asOf: '2026-12',
  },
  {
    id: 'boa-business-customized-cash',
    issuer: 'boa',
    name: 'Bank of America Business Advantage Customized Cash Rewards Mastercard Credit Card',
    aliases: ['Bank of America Business Advantage Customized Cash Rewards Mastercard'],
    short: 'Business Customized Cash',
    nick: L('BoA Business Customized Cash', '美银商业卡 Customized Cash', '美銀商務卡 Customized Cash'),
    // 改名前叫 Business Advantage Cash Rewards：Notion 里写旧名字的也认得出（名字里没有 Customized，光靠正式名字对不上）
    formerly: ['Bank of America Business Advantage Cash Rewards Mastercard'],
    network: 'mastercard',
    kind: 'business',
    fee: 0,
    program: 'cash',
    face: ['#9e1c31', '#440a15'],
    // 3% 自选类别写成 pick（和个人版一样）：加油站（默认）、办公用品、旅行、电视 / 电信和无线通讯（phone）、电脑服务、商业咨询，六个都能选
    earn: [
      { key: 'choice3', rate: 3, cats: [], pick: { kind: 'choice', per: 'month', n: 1, keep: true, from: ['gas', 'office', 'travel', 'phone', 'computerServices', 'consulting'] },
        limit: { key: 'bcc', usd: 50000, per: 'year' },
        note: L('The one category you choose (gas stations by default; you can change it once a month)', '自选的一个类别（默认加油站；每个自然月能改一次）', '自選的一個類別（預設加油站；每個月能改一次）'),
        cap: L('First $50,000 each calendar year, shared with the 2% dining; 1% after that', '和 2% 的餐饮合计每个自然年 $50,000 以内，超过的 1%', '和 2% 的餐飲合計每個日曆年 $50,000 以內，超過的 1%') },
      {
        rate: 2, cats: ['dining'], note: L('Dining', '餐饮', '餐飲'),
        key: 'dining2', limit: { key: 'bcc', usd: 50000, per: 'year' }, cap: L('First $50,000 each calendar year, shared with the 3% choice category; 1% after that', '和 3% 自选类别合计每个自然年 $50,000 以内，超过的 1%', '和 3% 自選類別合計每個日曆年 $50,000 以內，超過的 1%'),
      },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      ],
    tips: [
      L('3% in one category you choose: gas stations (the default), office supply stores, travel, TV / telecom & wireless, computer services, or business consulting services. You can change it once each calendar month; it shares the $50,000 yearly cap with the 2%.',
        '3% 自选一个类别：加油站（默认）、办公用品店、旅行、电视 / 电信和无线通讯、电脑服务、商业咨询服务。每个自然月能改一次；和 2% 合计每个自然年 $50,000 封顶。',
        '3% 自選一個類別：加油站（預設）、辦公用品店、旅遊、電視 / 電信與行動通訊、電腦服務、商業顧問服務。每個月能改一次；和 2% 合計每個日曆年 $50,000 封頂。'),
      L('With Preferred Rewards for Business Platinum Honors (75%): 5.25% in the choice category, 3.5% on dining, 1.75% on everything else.',
        '有 Preferred Rewards for Business Platinum Honors（75%）时：自选类别 5.25%，餐饮 3.5%，其他 1.75%。',
        '有 Preferred Rewards for Business Platinum Honors（75%）時：自選類別 5.25%，餐飲 3.5%，其他 1.75%。'),
      PREFERRED_BIZ,
      BIZ_524,
    ],
    sources: ['https://business.bankofamerica.com/en/credit-cards/business-advantage-customized-cash-rewards', 'https://www.bankofamerica.com/smallbusiness/credit-cards/products/cash-back-business-credit-card/'],
    asOf: '2026-06',
  },

  // ---------- Wells Fargo ----------
  {
    id: 'wf-active-cash',
    issuer: 'wf',
    name: 'Wells Fargo Active Cash Credit Card',
    aliases: ['Wells Fargo Active Cash Card'],
    short: 'Active Cash',
    nick: L('WF Active Cash', '富国 Active Cash', '富國 Active Cash'),
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'cash',
    face: ['#d23b3b', '#84191c'],
    earn: [
      { rate: 2, cats: ['other'], note: ALL_PURCHASES },
    ],
    benefits: [],
    perks: [
      coverPerk(CELL_600),
    ],
    tips: [
      FTF3,
      L("Wells Fargo lets you combine rewards across your Wells Fargo cards; moving Active Cash rewards into an Autograph Journey may let you transfer them to airline partners (to be confirmed).",
        "富国名下几张卡的奖励能合并；把 Active Cash 的返现并到 Autograph Journey，也许就能转给航空公司，待确认。",
        "富國名下幾張卡的回饋能合併；把 Active Cash 的回饋併到 Autograph Journey，也許就能轉給航空公司，待確認。"),
    ],
    sources: ['https://creditcards.wellsfargo.com/active-cash-credit-card/'],
    asOf: '2026-06',
  },
  {
    id: 'wf-autograph',
    issuer: 'wf',
    bank: 'Wells Fargo Bank, N.A.',
    name: 'Wells Fargo Autograph Card',
    short: 'Autograph',
    nick: L('WF Autograph', '富国 Autograph', '富國 Autograph'),
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'wf',
    face: ['#2f2b3b', '#111017'],
    earn: [
      {
        // 电话套餐只是手机和座机（不含网费、有线电视）：用手机话费（cellPhone），座机没有类别、写在条件里
        rate: 3, cats: ['dining', 'travel', 'gas', 'transit', 'streaming', 'cellPhone'],
        note: L('Unlimited 3x on restaurants, travel, gas and EV charging stations, transit, eligible streaming and phone plans (cell phone and landline); merchant coding applies.',
          '餐厅、旅行、加油及电动车充电站、公共交通、合格流媒体、电话套餐（手机和座机）不限额 3 倍；以商户分类为准。',
          '餐廳、旅遊、加油及電動車充電站、大眾運輸、合格串流影音、電信方案（手機和市話）無上限 3 倍；以商家分類為準。'),
      },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      classifiedPerk("protection", CELL_600, { sameAs: "perk:2" }),
      classifiedPerk("service", NO_FTF),
      coverPerk(L('Phone coverage: full monthly bill required; starts next calendar month; up to 2 claims / $1,200 per 12 months; unexplained loss excluded.', '手机险须付全额月费，次月起保障；每 12 个月最多 2 次、合计 $1,200；不保不明遗失。', '手機險須付全額月費，次月起保障；每 12 個月最多 2 次、合計 $1,200；不保不明遺失。')),
      coverPerk(L('Rental damage/theft: up to $50,000; pay fully with card/rewards, decline rental CDW. US: secondary, 15 days; abroad: primary, 31 days. Israel, Jamaica and both Irelands excluded.', '租车损坏或被盗最高 $50,000；须用卡或关联积分全额支付、拒绝租车公司 CDW。美国次要险限 15 天，境外主要险限 31 天；不含以色列、牙买加、爱尔兰及北爱尔兰。', '租車損壞或失竊最高 $50,000；須用卡或關聯點數全額支付、拒絕租車公司 CDW。美國次要險限 15 天，境外主要險限 31 天；不含以色列、牙買加、愛爾蘭及北愛爾蘭。')),
      classifiedPerk("service", L('Travel/emergency referrals; actual services at your expense.', '旅行及紧急援助提供转介，实际服务自费。', '旅遊及緊急援助提供轉介，實際服務自費。')),
      classifiedPerk("service", L('Roadside dispatch: pay per use; no enrollment.', '道路救援按次收费，无须登记。', '道路救援按次收費，無須登錄。')),
      classifiedPerk("service", L('Emergency cash/card replacement after approval; fees and interest apply.', '紧急现金或补卡须获批准，适用费用和利息。', '緊急現金或補卡須獲核准，適用費用和利息。')),
      classifiedPerk("service", L('Visa Signature concierge: 24/7; purchases at your expense.', 'Visa Signature 礼宾全天服务，购买的商品及服务自费。', 'Visa Signature 禮賓全天服務，購買的商品及服務自費。')),
      classifiedPerk("offers", L('Visa hotel collection: book via its site/concierge for breakfast for two, $25 dining credit, Wi-Fi, best-rate guarantee and VIP status; upgrades/late checkout subject to availability and property terms.', 'Visa 酒店精选须经其网站或礼宾预订，含双人早餐、$25 餐饮额度、Wi-Fi、最优房价保证和贵宾待遇；升级及延迟退房视房况，依酒店条款。', 'Visa 飯店精選須經其網站或禮賓預訂，含雙人早餐、$25 餐飲額度、Wi-Fi、最優房價保證和貴賓待遇；升等及延遲退房視房況，依飯店條款。'), { parts: [{ key: "stay", kind: "travel", name: L("Visa hotel stay benefits", "Visa 酒店住宿待遇", "Visa 飯店住宿待遇"), enroll: false }, { key: "credit", kind: "offers", name: L("Visa hotel dining credit", "Visa 酒店餐饮额度", "Visa 飯店餐飲額度"), enroll: false }] }),
      classifiedPerk("offers", L('My Wells Fargo Deals: activate and pay the merchant directly with the eligible card before the deal expires; individual terms apply.', 'My Wells Fargo Deals 须激活，并在到期前用合格卡直接向商户付款，依各项活动条款。', 'My Wells Fargo Deals 須啟用，並在到期前用合格卡直接向商家付款，依各項活動條款。'), { key: "wfDeals", offerProgram: "wf" }),
      classifiedPerk("service", L('Autograph Card Exclusives: limited event tickets require an eligible card during the sales window; availability and seller fees apply.', 'Autograph 专属活动门票须在售票时段用合格卡购买，数量有限，适用售票方费用。', 'Autograph 專屬活動門票須在售票時段用合格卡購買，數量有限，適用售票方費用。')),
      coverPerk(L('Zero liability for promptly reported unauthorized transactions.', '及时报告的未经授权交易享零责任保护。', '及時通報的未經授權交易享零責任保障。')),
      classifiedPerk("redemption", L('Points can fund cash redemptions, charitable donations, travel, gift cards, eligible purchase credits, PayPal purchases and partner transfers. Under the Autograph rewards addendum, online transfers start at 1 point and go to a loyalty account in an identical name; points are deducted immediately, transfers usually post near real-time but may take 72 hours, and cannot be reversed. Points do not expire while the card account is open; closure is subject to the forfeiture terms and exceptions.',
        '积分可兑换现金、慈善捐赠、旅行、礼品卡、合格消费抵扣、PayPal 消费及转点。按 Autograph 奖励附录，在线转点最低 1 点，伙伴账户须同名；积分立即扣除，通常接近实时到账，也可能需 72 小时，转出不可撤销。信用卡账户保持开放时积分不过期；关卡按作废条款及例外处理。',
        '點數可兌換現金、慈善捐贈、旅遊、禮品卡、合格消費折抵、PayPal 消費及轉點。依 Autograph 獎勵附錄，線上轉點最低 1 點，夥伴帳戶須同名；點數立即扣除，通常接近即時入帳，也可能需 72 小時，轉出不可撤銷。信用卡帳戶保持開立時點數不過期；停卡依失效條款及例外處理。')),
    ],
    pending: [{ on: 'earn:0', text: L('The complete list of streaming services eligible for 3x remains unconfirmed; check with Wells Fargo before relying on the bonus.', '可获 3 倍的流媒体完整适用名单仍待确认，依赖加倍前请向 Wells Fargo 确认。', '可獲 3 倍的串流影音完整適用名單仍待確認，依賴加倍前請向 Wells Fargo 確認。') }, { on: 'perk:12', text: L('Transfer minimum, identical-name requirement, timing, finality and account-closure exceptions remain unconfirmed; review the applicable rewards addendum before transferring or closing the card.', '转点最低数量、同名要求、到账时间、不可撤销及停卡例外仍待确认；转点或停卡前请查适用的奖励附录。', '轉點最低數量、同名要求、入帳時間、不可撤銷及停卡例外仍待確認；轉點或停卡前請查適用的獎勵附錄。') }],
    tips: [
      L('The 3x covers most everyday spending except groceries; pair it with a 2% card (such as Active Cash) for the rest.',
        '3x 涵盖了超市以外的大部分日常消费；其他消费配一张 2% 的卡（比如 Active Cash）。',
        '3x 涵蓋了超市以外的大部分日常消費；其他消費搭一張 2% 的卡（例如 Active Cash）。'),
      L('Bonus points depend on Visa merchant codes. Bundled or third-party-billed streaming/phone plans, phones/accessories, bakery or grocery dining, third-party food delivery, and fuel/charging at grocery stores, clubs, superstores, repair shops or car washes may not qualify. Net purchases exclude cash equivalents, transfers, fees, interest, gambling and disputed/illegal transactions; amounts round to whole dollars.',
        '加倍依 Visa 商户分类；捆绑或第三方代收的流媒体及电话套餐、手机配件、面包店或超市餐饮、第三方外送，以及超市、会员店、大卖场、维修店或洗车店的加油充电可能不适用。净消费不含现金等价物、转账、费用、利息、博彩及争议或违法交易；金额四舍五入到整美元。',
        '加倍依 Visa 商家分類；綁定或第三方代收的串流影音及電信方案、手機配件、麵包店或超市餐飲、第三方外送，以及超市、會員店、量販店、維修店或洗車店的加油充電可能不適用。淨消費不含現金等價物、轉帳、費用、利息、博弈及爭議或違法交易；金額四捨五入到整美元。'),
    ],
    sources: ['https://creditcards.wellsfargo.com/autograph-visa-credit-card/',
      'https://www.wellsfargo.com/credit-cards/documents/autograph-visa-benefits/?FPID=012988I6P10000&cx_nm=CXNAME_CSMPD&product_code=CC&sub_channel=WEB&subproduct_code=AU&vendor_code=WF',
      'https://www.wellsfargo.com/credit-cards/documents/autograph-visa-terms/?FPID=012988I6P10000&cx_nm=CXNAME_CSMPD&product_code=CC&sub_channel=WEB&subproduct_code=AU&vendor_code=WF',
      'https://www.wellsfargo.com/credit-cards/documents/autograph-visa-agreement/?FPID=012988I6P10000&cx_nm=CXNAME_CSMPD&product_code=CC&sub_channel=WEB&subproduct_code=AU&vendor_code=WF',
      'https://www.wellsfargo.com/credit-cards/autograph-visa/streaming/?FPID=012988I6P10000&cx_nm=CXNAME_CSMPD&product_code=CC&sub_channel=WEB&subproduct_code=AU&vendor_code=WF',
      'https://consumercard.wellsfargorewards.com/#/tnc'],
    asOf: '2026-12',
  },
  {
    id: 'wf-autograph-journey',
    issuer: 'wf',
    name: 'Wells Fargo Autograph Journey Visa Card',
    short: 'Autograph Journey',
    nick: L('WF Autograph Journey', '富国 Autograph Journey', '富國 Autograph Journey'),
    network: 'visa',
    kind: 'personal',
    fee: 95,
    program: 'wf',
    face: ['#3e4b46', '#141b18'],
    earn: [
      { rate: 5, cats: ['hotels'], note: L('Hotels', '酒店', '飯店') },
      { rate: 4, cats: ['flights'], note: L('Airlines', '航空公司', '航空公司') },
      { rate: 3, cats: ['travel', 'dining'], note: L('Other travel (car rentals, cruises, travel agencies…) and restaurants', '其他旅行（租车、邮轮、旅行社等）和餐厅', '其他旅遊（租車、郵輪、旅行社等）和餐廳') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      coverPerk(L('Cell phone protection up to $1,000 per claim ($25 deductible) when you pay your monthly phone bill with the card',
        '手机保险：用这张卡付每月话费，手机损坏、被盗每次最多赔 $1,000（自付 $25）',
        '手機保險：用這張卡付每月電信費，手機損壞、失竊每次最多賠 $1,000（自付額 $25）')),
      coverPerk(L('Trip cancellation / interruption and lost baggage protection; auto rental collision damage waiver', '行程取消 / 中断、行李丢失的保险；租车碰撞险', '行程取消 / 中斷、行李遺失的保險；租車碰撞險')),
      classifiedPerk("service", NO_FTF),
    ],
    tips: [
      // 额度知道，按自然年还是卡年重置拿不准：写错了「这一期」就算错，所以不进 benefits，让用户先自己加一项
      L("$50 back once a year after a $50+ airline purchase. Whether it resets by calendar year or card year is to be confirmed; until then you can track it as a custom benefit.",
        "每年一次：买满 $50 的机票返还 $50。按自然年还是卡年重置待确认，可以先自己加一项自定义福利来追踪。",
        "每年一次：買滿 $50 的機票回饋 $50。按日曆年還是持卡年度重置待確認，可以先自己加一項自訂福利來追蹤。"),
      L('Points transfer to airline and hotel partners such as Air France-KLM Flying Blue, British Airways, Avianca LifeMiles and Choice Privileges (check the current list), or redeem for cash at the quoted rate (current rate unconfirmed).',
        '积分能转给航空、酒店伙伴（比如 Air France-KLM Flying Blue、British Airways、Avianca LifeMiles、Choice Privileges，以官网现在的名单为准），或者按当时报价换现金（比例待确认）。',
        '點數能轉給航空、飯店夥伴（例如 Air France-KLM Flying Blue、British Airways、Avianca LifeMiles、Choice Privileges，以官網現在的名單為準），或依當時報價換現金（比例待確認）。'),
      L('To drop the annual fee you can usually product change to the no-fee Autograph or Active Cash.', '不想付年费时一般能转成无年费的 Autograph 或 Active Cash。', '不想付年費時通常能轉成免年費的 Autograph 或 Active Cash。'),
    ],
    sources: ['https://creditcards.wellsfargo.com/autograph-journey-visa-credit-card/'],
    asOf: '2026-06',
  },

  // 2026-12-10 查阅 Micro Center 官方客服、支付说明、首页的宣传区（docs/research/merchant-product-evidence-2026-12-10.md）：确认了名字、发卡银行、只能店内用。
  // 专属产品页打不开；银行公开协议截至 2022 年 10 月（免年费只能当历史资料）。卡组织、现行年费、怎么攒点没确认：network、fee 写 null，不凑成 Visa / 0；
  // 宣传的即刻 5% 折扣条款没读全，不当成返现（earn 是空的，program 不写），「用哪张卡」不排它；store：商店卡，只在这家店推荐
  {
    id: 'micro-center-insider',
    issuer: 'wf',
    name: 'Micro Center Insider Credit Card',
    short: 'Micro Center Insider',
    nick: L('Micro Center card', 'Micro Center 商店卡', 'Micro Center 商店卡'),
    network: null,
    store: { merchant: 'micro-center', inStore: true, online: false },
    kind: 'personal',
    fee: null,
    program: '',
    face: ['#b3262f', '#5c1216'],
    earn: [],
    benefits: [],
    perks: [
      classifiedPerk("service", L('For eligible in-store purchases at Micro Center; online purchases are not accepted. Reserving online and paying in the store is not the same as paying online — check at checkout.',
        '在 Micro Center 店内合格消费时用；不接受线上购买。网上预订、到店付款和线上付款是两回事，以结账时为准。',
        '在 Micro Center 店內合格消費時使用；不接受線上購買。網路預訂、到店付款和線上付款是兩回事，以結帳時為準。')),
    ],
    pending: [
      { on: 'fee', text: L("current annual fee; Wells Fargo's public cardholder agreement (as of October 2022) shows no annual fee, which is historical evidence only",
        '现行年费；Wells Fargo 公开的持卡人协议（截至 2022 年 10 月）写的是免年费，只能当历史资料', '現行年費；Wells Fargo 公開的持卡人協議（截至 2022 年 10 月）寫的是免年費，只能當歷史資料') },
      { on: 'perks', text: L("the 5% instant discount advertised on Micro Center's site: exclusions and whether it combines with financing, so it is not counted as cash back or used in recommendations",
        '官网宣传的即刻 5% 折扣：排除项、能不能和分期融资同时用，不当成返现，也不进推荐', '官網宣傳的即刻 5% 折扣：排除項目、能不能和分期融資同時使用，不當成現金回饋，也不納入推薦') },
      { on: 'perks', text: L('the card network and whether the card works outside Micro Center; Billfold only suggests it at Micro Center',
        '卡组织、能不能在 Micro Center 以外的地方用；钱夹只在 Micro Center 推荐它', '發卡組織、能不能在 Micro Center 以外的地方使用；錢夾只在 Micro Center 推薦它') },
    ],
    bank: 'Wells Fargo Bank, N.A.',
    sources: ['https://microcenter.zendesk.com/hc/en-us/articles/24427437651351-What-forms-of-payment-can-I-use', 'https://www.microcenter.com/site/customer-support/payment-financing-options.aspx',
      'https://www.microcenter.com/site/default.aspx?storeid=115', 'https://www.microcenter.com/site/content/mcinsidercard.aspx', 'https://retailservices.sec.wellsfargo.com/pdf/ccra/micro_center.pdf'],
    asOf: '2026-12',
  },

  // ---------- U.S. Bank ----------
  // nick 里写「US Bank」：发卡行名字「U.S. Bank」搜索时拆成 u、s 两个字母，搜「US Bank」「USB」对不上
  {
    id: 'usbank-altitude-connect',
    issuer: 'usbank',
    name: 'U.S. Bank Altitude Connect Visa Signature Card',
    short: 'Altitude Connect',
    nick: L('USB Altitude Connect', 'US Bank Altitude Connect', 'US Bank Altitude Connect'),
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'usb',
    face: ['#2187a6', '#0d4355'],
    earn: [
      { rate: 5, cats: ['portal'], portal: true, note: USB_PORTAL },
      { rate: 4, cats: ['travel', 'gas', 'ev'], note: L('Travel, gas stations and EV charging stations', '旅行、加油站、电动车充电站', '旅遊、加油站、電動車充電站') },
      { rate: 2, cats: ['groceries', 'dining', 'streaming'], note: L('Grocery stores and grocery delivery, dining, streaming services', '超市和生鲜配送、餐饮、流媒体', '超市和生鮮外送、餐飲、串流影音') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [
      { key: 'ge', name: GE_NAME, value: 100, period: '4y', note: GE_NOTE },
    ],
    perks: [
      classifiedPerk("service", NO_FTF),
    ],
    tips: [
      USB_POINTS,
      L("U.S. Bank has added quarterly caps to bonus categories on some of its cards; whether the 4x and 2x here are capped is to be confirmed.",
        "U.S. Bank 给自家几张卡的加倍类别加过每季度上限；这里的 4x、2x 有没有上限待确认。",
        "U.S. Bank 替幾張卡的加倍類別加過每季上限；這裡的 4x、2x 有沒有上限待確認。"),
    ],
    // 待确认：会影响现在怎么用的缺口，卡片页写在对应项目旁边
    pending: [
      { on: 'benefit:ge', text: L("Global Entry now costs $120; whether this card’s credit rose too",
        "Global Entry 申请费现在是 $120，这张卡的报销是否也调到 $120",
        "Global Entry 申請費現在是 $120，這張卡的報銷是否也調到 $120") },
    ],
    sources: ['https://www.usbank.com/credit-cards/altitude-connect-visa-signature-credit-card.html'],
    asOf: '2025-06',
  },
  {
    id: 'usbank-altitude-go',
    issuer: 'usbank',
    name: 'U.S. Bank Altitude Go Visa Signature Card',
    short: 'Altitude Go',
    nick: L('USB Altitude Go', 'US Bank Altitude Go', 'US Bank Altitude Go'),
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'usb',
    face: ['#2b3a4a', '#121a23'],
    earn: [
      {
        rate: 4, cats: ['dining'], note: L('Dining, takeout and restaurant delivery', '餐饮（含外带、外卖）', '餐飲（含外帶、外送）'),
        key: 'dining4', limit: { usd: 2000, per: 'quarter' }, cap: L('First $2,000 each quarter, then 1x', '每季度前 $2,000，超过的 1x', '每季前 $2,000，超過的 1x'),
      },
      { rate: 2, cats: ['groceries', 'streaming', 'gas', 'ev'], note: L('Grocery stores and grocery delivery, streaming services, gas stations and EV charging stations', '超市和生鲜配送、流媒体、加油站、电动车充电站', '超市和生鮮外送、串流影音、加油站、電動車充電站') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      classifiedPerk("service", NO_FTF),
    ],
    tips: [
      // 要连续 11 个月有流媒体消费才给，不是按日历的期：就算还有也追踪不了，只写提示
      L("There may be a $15 credit each year after 11 consecutive months of streaming purchases on the card; to be confirmed.",
        "可能有：连续 11 个月用这张卡付流媒体，每年返还 $15，待确认。",
        "可能有：連續 11 個月用這張卡付串流影音，每年回饋 $15，待確認。"),
      USB_POINTS,
    ],
    sources: ['https://www.usbank.com/credit-cards/altitude-go-visa-signature-credit-card.html'],
    asOf: '2025-06',
  },
  {
    id: 'usbank-altitude-reserve',
    issuer: 'usbank',
    name: 'U.S. Bank Altitude Reserve Visa Infinite Card',
    short: 'Altitude Reserve',
    nick: L('USB AR', 'US Bank Altitude Reserve（AR）', 'US Bank Altitude Reserve（AR）'),
    network: 'visa',
    kind: 'personal',
    fee: 400,
    program: 'usb',
    face: ['#3b3e44', '#0f1013'],
    earn: [
      { rate: 10, cats: ['portal'], portal: true, portalFor: ['hotels', 'carRental'], note: USB_PORTAL, src: ['https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits/program-rules'] },
      { rate: 5, cats: ['portal'], portal: true, portalFor: ['flights'], note: L('Prepaid flights in the U.S. Bank Travel Center', '在 U.S. Bank Travel Center 预付订机票', '在 U.S. Bank Travel Center 預付訂機票'), src: ['https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits/program-rules'] },
      { rate: 3, cats: ['travel'], note: L('Travel', '旅行', '旅遊') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [
      {
        key: 'travel', name: L('Annual travel credit', '每年旅行额度', '年度旅遊額度'), value: 325, period: 'cardYear', holder: 'account',
        note: L('Up to $325 per account each cardmember year, based on the account opening date, for travel purchased in the U.S. Bank Travel Center. Credits usually post 2–3 business days after the purchase posts; allow 1–2 statement cycles.',
          '以开户日期计算的每个持卡年度，账户在 U.S. Bank Travel Center 购买旅行最多自动返还 $325。通常在消费入账后 2–3 个工作日返还，账单显示可能需 1–2 个周期。',
          '以開戶日期計算的每個持卡年度，帳戶在 U.S. Bank Travel Center 購買旅遊最多自動回饋 $325。通常在消費入帳後 2–3 個工作日回饋，帳單顯示可能需 1–2 個週期。'),
        src: ['https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits'],
      },
      { key: 'ge', name: GE_NAME, value: 120, period: '4y', note: GE_NOTE, src: ['https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits'] },
    ],
    perks: [
      classifiedPerk("travel", L('Priority Pass Select airport lounge membership (a limited number of free visits each year)', 'Priority Pass Select 机场休息室会籍（每年免费次数有限）', 'Priority Pass Select 機場貴賓室會籍（每年免費次數有限）')),
      coverPerk(L('Trip cancellation / interruption, trip delay and lost luggage protection', '行程取消 / 中断、行程延误、行李丢失的保险', '行程取消 / 中斷、行程延誤、行李遺失的保險')),
      classifiedPerk("service", NO_FTF),
    ],
    tips: [
      L('U.S. Bank stopped taking new applications for this card; existing cardholders can keep it.', 'U.S. Bank 已经不接受这张卡的新申请；已经有卡的可以继续用。', 'U.S. Bank 已經不接受這張卡的新申請；已經有卡的可以繼續使用。'),
      L('Travel and Real-Time Rewards redemptions use the quote shown in the Rewards Center. The reference point value in settings is an estimate.',
        '旅行和 Real-Time Rewards 兑换以 Rewards Center 当次报价为准；设置里的积分估值是参考值。',
        '旅遊和 Real-Time Rewards 兌換以 Rewards Center 當次報價為準；設定裡的點數估值是參考值。'),
      L('Mobile wallet purchases earn 3X on the first $5,000 each billing cycle, then 1X. Apple Pay, Google Wallet and Samsung Pay qualify; Google Pay depends on how the payment is processed. Travel and mobile-wallet bonuses do not stack.',
        '每个账单周期手机钱包消费前 $5,000 为 3 倍，之后 1 倍。Apple Pay、Google Wallet、Samsung Pay 符合条件；Google Pay 取决于交易处理方式。旅行和钱包加倍不叠加。',
        '每個帳單週期行動支付消費前 $5,000 為 3 倍，之後 1 倍。Apple Pay、Google Wallet、Samsung Pay 符合條件；Google Pay 取決於交易處理方式。旅遊與錢包加倍不疊加。'),
    ],
    sources: ['https://www.usbank.com/credit-cards/benefits.html', 'https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits', 'https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits/program-rules'],
    asOf: '2026-12',
  },
  {
    id: 'usbank-cash-plus',
    issuer: 'usbank',
    name: 'U.S. Bank Cash+ Visa Signature Card',
    short: 'Cash+',
    nick: L('USB Cash+', 'US Bank Cash+', 'US Bank Cash+'),
    aliases: ['U.S. Bank Cash Plus'],
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'cash',
    face: ['#1b7f70', '#0a3d36'],
    // 5% 两类、2% 一类都是每季度自己选（不选就只有 1%，不会沿用上一季：keep 不写）。5% 的十二类一个对一个：「电视 / 网络 / 流媒体」
    // 是流媒体加上网费和有线电视（also），「手机话费」单独一类，电影院不是所有娱乐；2% 的「加油和电动车充电」是一类，「超市和生鲜配送」含网上买菜（下级类别）
    earn: [
      { key: 'choice5', rate: 5, cats: [], pick: { kind: 'choice', per: 'quarter', n: 2,
        from: ['fastFood', 'utilities', 'streaming', 'cellPhone', 'department', 'electronics', 'transit', 'gym', 'movies', 'sportingGoods', 'furniture', 'clothing'],
        also: { streaming: ['tvInternet'] } },
        limit: { usd: 2000, per: 'quarter' },
        note: L('The two categories you choose each quarter', '每季度自选的两个类别', '每季自選的兩個類別'),
        cap: L('First $2,000 in combined purchases each quarter, then 1%', '每季度合计前 $2,000，超过的 1%', '每季合計前 $2,000，超過的 1%') },
      { key: 'choice2', rate: 2, cats: [], pick: { kind: 'choice', per: 'quarter', n: 1, from: ['gas', 'groceries', 'dining'], also: { gas: ['ev'] } },
        note: L('The one everyday category you choose each quarter', '每季度自选的一个日常类别', '每季自選的一個日常類別') },
      { rate: 5, cats: ['portal'], portal: true, note: L('Prepaid air, hotel and car reservations booked directly in the U.S. Bank Rewards Center', '在 U.S. Bank 的 Rewards Center 预付订的机票、酒店、租车', '在 U.S. Bank 的 Rewards Center 預付訂的機票、飯店、租車') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      ],
    tips: [
      L('5% on two categories you choose each quarter, on the first $2,000 in combined purchases (then 1%). The list includes fast food, home utilities, TV / internet / streaming, cell phone providers, department stores, electronics stores, ground transportation, gyms, movie theaters, sporting goods, furniture and select clothing stores.',
        '每季度自选两个 5% 类别，合计每季度前 $2,000（超过的 1%）。能选的有快餐、水电燃气、电视 / 网络 / 流媒体、手机话费、百货商店、电子产品店、地面交通、健身房、电影院、体育用品店、家具店、指定服装店等。',
        '每季自選兩個 5% 類別，合計每季前 $2,000（超過的 1%）。能選的有速食、水電瓦斯、電視 / 網路 / 串流、手機電信費、百貨公司、3C 賣場、地面交通、健身房、電影院、運動用品店、家具店、指定服飾店等。'),
      L('Plus 2% on one everyday category you choose: gas & EV charging, grocery stores & grocery delivery, or restaurants.',
        '另外自选一个 2% 的日常类别：加油和电动车充电、超市和生鲜配送、餐厅三选一。',
        '另外自選一個 2% 的日常類別：加油和電動車充電、超市和生鮮外送、餐廳三選一。'),
      L('Pick again every quarter in the app or online; if you do not, those purchases earn only 1%.', '每季度都要在 App 或网站上重新选，不选就只有 1%。', '每季都要在 App 或網站上重新選，沒選就只有 1%。'),
    ],
    sources: ['https://www.usbank.com/credit-cards/cash-plus-visa-signature-credit-card.html'],
    asOf: '2026-06',
  },
  {
    id: 'usbank-smartly',
    issuer: 'usbank',
    name: 'U.S. Bank Smartly Visa Signature Card',
    short: 'Smartly',
    nick: L('USB Smartly', 'US Bank Smartly', 'US Bank Smartly'),
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'cash',
    face: ['#2b307a', '#13163d'],
    earn: [
      { rate: 2, cats: ['other'], note: L('All purchases; higher with a Smartly Savings balance (see tips)', '所有消费；有 Smartly 储蓄余额时更高（见提示）', '所有消費；有 Smartly 儲蓄餘額時更高（見提示）') },
    ],
    benefits: [],
    perks: [
      ],
    tips: [
      L("The rate goes up with your U.S. Bank Smartly Savings balance, up to 4% at the top tier, on a limited amount of spending each billing cycle. The tiers and requirements are to be confirmed.",
        "返现比例和 U.S. Bank Smartly 储蓄账户的余额挂钩：余额越高越多，最高一档 4%，每个账单周期计入加成的消费有上限。档位和条件待确认。",
        "回饋比例和 U.S. Bank Smartly 儲蓄帳戶的餘額掛鉤：餘額越高越多，最高一級 4%，每個帳單週期計入加成的消費有上限。級距和條件待確認。"),
      // boost 是「多拿百分之几」，按 2% 的基础倍数换算
      L('Enter your tier as a boost when editing this card, as a percentage of the 2%: 3% is 50, 4% is 100.',
        '在编辑里把你那一档填成加成，按 2% 的百分比算：3% 填 50，4% 填 100。',
        '在編輯裡把你那一級填成加成，按 2% 的百分比算：3% 填 50，4% 填 100。'),
    ],
    sources: ['https://www.usbank.com/credit-cards/smartly-visa-signature-credit-card.html'],
    asOf: '2025-06',
  },

  // ---------- Discover ----------
  {
    id: 'discover-it-cash',
    issuer: 'discover',
    name: 'Discover it Cash Back Credit Card',
    short: 'Discover it',
    nick: L('Discover it', 'Discover it（发现卡）', 'Discover it（發現卡）'),
    aliases: ['Discover it', 'Discover it Cash Back'],
    network: 'discover',
    kind: 'personal',
    fee: 0,
    program: 'cash',
    face: ['#f28a24', '#b4470d'],
    earn: [
      { key: 'rotating', rate: 5, cats: [], pick: { kind: 'rotating', per: 'quarter', activate: true }, limit: { usd: 1500, per: 'quarter' },
        note: L("Categories that rotate every quarter (see Discover's calendar); activate each quarter", '每季度轮换的类别（看 Discover 的日历），每个季度都要激活', '每季輪替的類別（看 Discover 的行事曆），每一季都要登錄啟用'),
        cap: L('First $1,500 in purchases each quarter, then 1%', '每季度前 $1,500，超过的 1%', '每季前 $1,500，超過的 1%') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      classifiedPerk("service", NO_FTF),
    ],
    tips: [
      L("5% in categories that rotate every quarter, on up to $1,500 in purchases per quarter (then 1%). Activate each quarter in the app or online, and check Discover's calendar for this quarter's categories.",
        '每季度轮换的 5% 类别，每季度消费 $1,500 以内（超过的 1%）：每季度都要在 App 或网站上激活，这季度是什么看 Discover 的日历。',
        '每季輪替的 5% 類別，每季消費 $1,500 以內（超過的 1%）：每季都要在 App 或網站上登錄啟用，這一季是什麼看 Discover 的行事曆。'),
      L('Cashback Match: new cardmembers get all the cash back from the first year matched at the end of that year.',
        'Cashback Match：新户第一年结束时，Discover 把第一年的返现再给一倍。',
        'Cashback Match：新戶第一年結束時，Discover 把第一年的現金回饋再給一倍。'),
      CAPONE,
    ],
    sources: ['https://www.discover.com/credit-cards/cash-back/it-card.html'],
    asOf: '2025-12',
  },
  {
    id: 'discover-it-miles',
    issuer: 'discover',
    name: 'Discover it Miles Credit Card',
    aliases: ['Discover it Miles'],
    short: 'Discover it Miles',
    nick: L('Discover it Miles', 'Discover it Miles（发现卡）', 'Discover it Miles（發現卡）'),
    network: 'discover',
    kind: 'personal',
    fee: 0,
    // Miles 每个固定 1 美分（换现金、抵旅行都一样），所以按返现算：每美元 1.5 Miles 就是 1.5%
    program: 'cash',
    face: ['#2b5f91', '#122b44'],
    earn: [
      { rate: 1.5, cats: ['other'], note: L('1.5 Miles per $1 on all purchases; each Mile is worth 1¢ as cash or a travel statement credit', '所有消费每美元 1.5 Miles；每个 Mile 固定 1 美分（换现金或抵旅行消费）', '所有消費每美元 1.5 Miles；每個 Mile 固定 1 美分（換現金或折抵旅遊消費）') },
    ],
    benefits: [],
    perks: [
      classifiedPerk("service", NO_FTF),
    ],
    tips: [
      L('Miles Match: new cardmembers get all the Miles from the first year matched at the end of that year, so 3% in year one.',
        'Miles Match：新户第一年结束时把第一年的 Miles 再给一倍，第一年相当于 3%。',
        'Miles Match：新戶第一年結束時把第一年的 Miles 再給一倍，第一年相當於 3%。'),
      CAPONE,
    ],
    sources: ['https://www.discover.com/credit-cards/travel/'],
    asOf: '2025-12',
  },

  // ---------- Apple ----------
  {
    id: 'apple-card',
    issuer: 'apple',
    name: 'Apple Card',
    short: 'Apple Card',
    nick: L('Apple Card', '苹果卡', '蘋果卡'),
    network: 'mastercard',
    kind: 'personal',
    fee: 0,
    program: 'apple',
    face: ['#f4f4f6', '#c8c8cd'],
    earn: [
      { rate: 3, cats: ['apple'], note: L('Purchases made directly with Apple: Apple Store, apple.com, App Store, Apple services and subscriptions', '直接向 Apple 买的：Apple Store、apple.com、App Store、Apple 的服务和订阅', '直接向 Apple 買的：Apple Store、apple.com、App Store、Apple 的服務和訂閱') },
      // 「用哪张卡」取倍数最大的那条：拿 Apple Card 的人大多用 Apple Pay 付，按 2% 算；实体卡的 1% 另写一条，卡片页上看得到
      { rate: 2, cats: ['other'], pay: 'applePay', note: L('With Apple Pay (in stores, in apps and online)', '要用 Apple Pay（店里、App 里、网上都算）', '要用 Apple Pay（店裡、App 裡、網路上都算）') },
      { rate: 1, cats: ['other'], note: L('With the titanium card, or where Apple Pay is not accepted', '用钛金属实体卡，或者不能用 Apple Pay 的地方', '用鈦金屬實體卡，或不能用 Apple Pay 的地方') },
    ],
    benefits: [],
    perks: [
      classifiedPerk("service", L('No fees: no annual, foreign transaction or late fees', '没有任何费用：没有年费、外币交易手续费、滞纳金', '沒有任何費用：沒有年費、海外交易手續費、逾期違約金')),
      classifiedPerk("offers", L('Select ACMI at U.S. Apple checkout for eligible products: 0% APR subject to credit approval and limit; tax and shipping use the regular APR. iPhone requires AT&T, T-Mobile or Verizon, excluding prepaid plans; refurbished products and certain special storefronts are excluded.', '美国 Apple 结账时须选择 ACMI，合格产品才可零利率分期，须获批且有可用额度；税费和运费按普通利率计息。iPhone 须选 AT&T、T-Mobile 或 Verizon，不含预付套餐；翻新产品和部分专门商店不适用。', '美國 Apple 結帳時須選擇 ACMI，合格產品才可零利率分期，須獲准且有可用額度；稅費和運費依一般利率計息。iPhone 須選 AT&T、T-Mobile 或 Verizon，不含預付方案；整修品和部分專門商店不適用。')),
      classifiedPerk("redemption", L('Daily Cash is earned after purchases post; transfers normally occur each business day and may be delayed. Choose Apple Cash or eligible Savings; untransferred cash can pay the card balance.', '消费入账后获得 Daily Cash，通常每个工作日转入，也可能延迟；可选 Apple Cash 或合格 Savings，未转入的返现可抵卡账单。', '消費入帳後獲得 Daily Cash，通常每個工作日轉入，也可能延遲；可選 Apple Cash 或合格 Savings，未轉入的現金回饋可抵卡帳單。')),
      classifiedPerk("earning", L('Select merchants offer 3% with Apple Pay; merchant, channel, location and purchase exclusions apply. See the merchant list and terms below.', '指定商家用 Apple Pay 可得 3%，须符合商家、渠道、地区及消费排除条件，详见下方商家名单及条款。', '指定商家用 Apple Pay 可得 3%，須符合商家、通路、地區及消費排除條件，詳見下方商家名單及條款。')),
      classifiedPerk("offers", L('Booking.com: eligible prepaid bookings through the Apple Card link earn 2% Travel Credits for future bookings; one completed eligible booking unlocks Genius Level 2. Provider terms apply.', 'Booking.com：经 Apple Card 专属链接预付合格预订，完成后得 2% 旅行额度供以后预订用；完成一笔合格预订可获 Genius 2 级，须符合服务商条款。', 'Booking.com：經 Apple Card 專屬連結預付合格預訂，完成後得 2% 旅行額度供以後預訂用；完成一筆合格預訂可獲 Genius 2 級，須符合服務商條款。'), { parts: [{ key: "credit", kind: "offers", name: L("Booking.com Travel Credits", "Booking.com 旅行积分", "Booking.com 旅遊點數"), enroll: false }, { key: "genius", kind: "travel", name: L("Booking.com Genius membership", "Booking.com Genius 会员", "Booking.com Genius 會員"), enroll: false }] }),
      classifiedPerk("offers", L('Hertz: book through the Wallet merchant link for eligible U.S. corporate-location rentals, up to 61 days: at least 5% off Pay Later base rates, roadside help, one extra driver and optional LDW at $16.95/day plus tax.', 'Hertz：通过钱包商家专属链接订合格美国直营门店租车，租期最多 61 天；Pay Later 基础价至少减 5%，含道路救援、一名额外驾驶人，可选 LDW 每天 $16.95 加税。', 'Hertz：透過錢包商家專屬連結訂合格美國直營據點租車，租期最多 61 天；Pay Later 基本價至少減 5%，含道路救援、一名額外駕駛人，可選 LDW 每天 $16.95 加稅。'), { parts: [{ key: "saving", kind: "offers", name: L("Hertz rental discount", "Hertz 租车折扣", "Hertz 租車折扣"), enroll: false }, { key: "service", kind: "travel", name: L("Hertz rental benefits", "Hertz 租车待遇", "Hertz 租車待遇"), enroll: false }] }),
      classifiedPerk("travel", L('Uber One: eligible new or returning subscribers aged 18+ in the U.S./Puerto Rico get six months through the exclusive link with Apple Card and Apple Pay; one per Uber account, monthly plan only, then $9.99/month until canceled.', 'Uber One：美国及波多黎各年满 18 岁、符合条件的新会员或回归会员，经专属链接用 Apple Card 与 Apple Pay 登记，享六个月试用；每个 Uber 账户一次、仅月付方案，之后每月 $9.99 自动续订至取消。', 'Uber One：美國及波多黎各年滿 18 歲、符合條件的新會員或回歸會員，經專屬連結用 Apple Card 與 Apple Pay 登錄，享六個月試用；每個 Uber 帳戶一次、僅月繳方案，之後每月 $9.99 自動續訂至取消。')),
      coverPerk(L('Mastercard Zero Liability covers unauthorized purchases subject to conditions and exceptions. Register for Mastercard ID Theft Protection for fraud alerts and resolution assistance; service terms apply.', 'Mastercard 零责任保障涵盖未经授权的消费，须符合条件与例外；身份盗用防护须登记，可获欺诈警示和处理协助，以服务条款为准。', 'Mastercard 零責任保障涵蓋未經授權的消費，須符合條件與例外；身分盜用防護須登錄，可獲詐欺警示和處理協助，以服務條款為準。')),
      classifiedPerk("service", L('Access Mastercard Travel & Lifestyle Services for participating hotel and rental offers and airport concierge services; availability, prices and provider terms apply.', '可使用 Mastercard Travel & Lifestyle Services 查询参与酒店、租车优惠及机场礼宾服务；供应、价格及资格以服务商条款为准。', '可使用 Mastercard Travel & Lifestyle Services 查詢參與飯店、租車優惠及機場禮賓服務；供應、價格及資格以服務商條款為準。')),
      classifiedPerk("service", L('Access Priceless Experiences and Priceless Golf for experiences, golf bookings and travel packages; individual offer terms and charges apply.', '可通过 Priceless Experiences 和 Priceless Golf 查询体验、高尔夫预订及旅行套餐；以各项优惠条款及收费为准。', '可透過 Priceless Experiences 和 Priceless Golf 查詢體驗、高爾夫預訂及旅遊套裝行程；以各項優惠條款及收費為準。')),
    ],
    tips: [
      L('3% also when you pay with Apple Pay at Ace Hardware, Booking.com (prepaid stays and car rentals booked through the exclusive link), ChargePoint, Duane Reade (New York and New Jersey stores), Exxon & Mobil, Hertz (booked on Hertz.com or the app, rented from and returned to U.S. corporate locations), Nike, Uber & Uber Eats, and Walgreens; not with the titanium card or the virtual card number. The list changes (T-Mobile is no longer on it), so check the Wallet app.',
        '用 Apple Pay 在这些商家付也是 3%：Ace Hardware、Booking.com（要从专属链接订、预付的住宿和租车）、ChargePoint、Duane Reade（纽约和新泽西的门店）、Exxon 和 Mobil 加油站、Hertz（在 Hertz.com 或 App 上订、美国直营门店取还车）、Nike、Uber 和 Uber Eats、Walgreens；用实体卡、虚拟卡号付不算。名单会变（T-Mobile 已经不在上面了），以「钱包」App 里的为准。',
        '用 Apple Pay 在這些商家付款也是 3%：Ace Hardware、Booking.com（要從專屬連結訂、預付的住宿和租車）、ChargePoint、Duane Reade（紐約和紐澤西的門市）、Exxon 和 Mobil 加油站、Hertz（在 Hertz.com 或 App 上訂、美國直營據點取還車）、Nike、Uber 和 Uber Eats、Walgreens；用實體卡、虛擬卡號付款不算。名單會變（T-Mobile 已經不在上面了），以「錢包」App 裡的為準。'),
      L('On January 7, 2026, Apple and Chase officially announced that Chase will become the new issuer of Apple Card, with the transition expected in about 24 months; Mastercard stays the network. Until then Goldman Sachs Bank USA is still the issuer and you keep using the card as usual; Apple will share details as the transition date approaches.',
        '2026 年 1 月 7 日 Apple 和 Chase 正式宣布：Chase 将成为 Apple Card 的新发卡行，预计过渡大约 24 个月，卡组织还是 Mastercard。过渡完成以前发卡行仍是 Goldman Sachs Bank USA，卡照常用；具体安排 Apple 会在临近时通知。',
        '2026 年 1 月 7 日 Apple 和 Chase 正式宣布：Chase 將成為 Apple Card 的新發卡銀行，預計過渡大約 24 個月，發卡組織還是 Mastercard。過渡完成以前發卡銀行仍是 Goldman Sachs Bank USA，卡照常用；詳細安排 Apple 會在接近時通知。'),
    ],
    changes: [
      { date: '2026-01-07', what: L('Apple and Chase announced that Chase will become the new issuer (transition expected in about 24 months; Goldman Sachs remains the issuer until then)',
        'Apple 和 Chase 宣布 Chase 将成为新发卡行（预计过渡大约 24 个月，在那以前仍由 Goldman Sachs 发卡）',
        'Apple 和 Chase 宣布 Chase 將成為新發卡銀行（預計過渡大約 24 個月，在那之前仍由 Goldman Sachs 發卡）') },
    ],
    // 发卡银行：Goldman Sachs Bank USA；2026-01-07 正式宣布换成 Chase，预计大约 24 个月，还没生效（effective 只照正式出处写，预计的时间到了也不算换了）
    bank: 'Goldman Sachs Bank USA',
    transitions: [{ to: 'JPMorgan Chase Bank, N.A.', announced: '2026-01-07',
      expected: L('About 24 months after the announcement', '公告后大约 24 个月', '公告後大約 24 個月'), effective: '',
      src: ['https://www.apple.com/newsroom/2026/01/chase-to-become-new-issuer-of-apple-card/', 'https://learn.applecard.apple/transition'] }],
    sources: ['https://www.apple.com/apple-card/', 'https://www.apple.com/newsroom/2026/01/chase-to-become-new-issuer-of-apple-card/', 'https://www.apple.com/apple-card/financial-health/', 'https://support.apple.com/en-us/120400', 'https://support.apple.com/en-us/119575', 'https://www.goldmansachs.com/terms-and-conditions/Apple-Card-Customer-Agreement.pdf', 'https://learn.applecard.apple/transition', 'https://www.apple.com/apple-card/monthly-installments/', 'https://learn.applecard.apple/benefits', 'https://www.mastercard.com/us/en/personal/find-a-card/card-benefits/apple-card-benefits.html'],
    asOf: '2026-12',
  },
]);
