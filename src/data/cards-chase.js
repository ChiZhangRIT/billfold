// @ts-check
// 内置资料：Chase 的卡（格式见 docs/CATALOG.md）。
// 凭 2026 年 6 月以前的知识写，都还没联网核对（verified: ''）。拿不准额度或重置方式的（United 2024 年改版加的几项额度、Southwest 2025 年的改版、
// IHG Premier 的 United TravelBank）不进 benefits，写在那张卡的 tips 里等核对：少一项可以先自己加自定义福利，多一项不存在的会让人白等一笔返还。
// 只在一家商户的加倍（Sapphire Reserve 的 Lyft 5x）和每季度轮换的 5x（Freedom Flex）没有对应的类别，写进 earn 会让「用哪张卡」整类排错，也放在 tips。
import { L, statusPerk, coverPerk } from './l.js';

/** @typedef {import('./catalog.js').BenefitDef} BenefitDef */

// 几张卡共用的句子：同一句话三种语言只写一遍，核对时改一处就够。只是某一张卡变了，就在那张卡里另写一句，不要改这里
const NO_FTF = L('No foreign transaction fees', '没有海外交易手续费', '沒有海外交易手續費');
const FTF3 = L('3% foreign transaction fee: use another card abroad.', '有 3% 的海外交易手续费，出国刷别的卡。', '有 3% 的海外交易手續費，出國刷別的卡。');
const PROTECT = L('Purchase protection and extended warranty', '购物保障和延长保修', '購物保障和延長保固');
const FREEDOM_INS = L('Trip cancellation / interruption insurance; secondary rental car coverage', '行程取消 / 中断保险；租车险是 secondary（先由自己的车险赔）', '行程取消 / 中斷保險；租車險是 secondary（先由自己的車險理賠）');
const DINING = L('Restaurants, including takeout and eligible delivery', '餐厅（含外带和符合条件的外送）', '餐廳（含外帶和符合資格的外送）');
const STREAMING = L('Select streaming services', '指定的流媒体服务', '指定的串流服務');
const DRUGSTORES = L('Drugstores', '药店', '藥局');
const CHASE_TRAVEL = L('Travel booked through Chase Travel', '通过 Chase Travel 订的旅行', '透過 Chase Travel 訂的旅遊');
const DASHPASS = L('Complimentary DashPass (activate by Dec 31, 2027)', '送 DoorDash 的 DashPass 会员（2027 年底前激活）', '送 DoorDash 的 DashPass 會員（2027 年底前啟用）');
// Sapphire Reserve 2025 改版新加的几项：此前申请的持卡人 2025-10-26 起有，这天以前只有 2025-06-23 起申请的一批有（前面另起一条 cohort）。
// 公告只写每项的年度总额，现在的分配（半年、每月、每笔）、截止日和登记要求照现行产品页写，推出时是否相同没有原文（核对清单记着），不当成 2025 年已核实的条款。
// 额度、周期一样，确认过这一批资格的跨过 2025-10-26 还是同一期、一份额度（core/benefits.js 的 joinedSpan）；没确认的从 2025-10-26 起算
const CSR_2025 = 'https://media.chase.com/news/the-most-rewarding-cards-are-here';
const CSR_PAGE = 'https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve';
// DoorDash 的 Chase 合作说明（2026-10-01 起 $15 替换原来的 $5 餐厅优惠）和 2024-08-01 的合作公告（当天起每月两笔 $10 非餐厅；2025-02-01 起每月 $5 餐厅）
const DD_HELP = 'https://help.doordash.com/en-us/consumers/article/chase-partnership';
const DD_2024 = 'https://about.doordash.com/en-us/news/doordash-and-chase-announce-expansion-of-partnership';
const CSR_EARLY = L('Applications from June 23, 2025; cardmembers who applied earlier have this benefit from October 26, 2025.',
  '2025 年 6 月 23 日起申请的账户；此前申请的持卡人自 2025 年 10 月 26 日起享有。',
  '2025 年 6 月 23 日起申請的帳戶；先前申請的持卡人自 2025 年 10 月 26 日起享有。');
/** @param {BenefitDef} b @returns {BenefitDef[]} */
const csr2025 = b => [
  { ...b, from: '2025-06-23', until: '2025-10-25', who: 'cohort', opened: { from: '2025-06-23' }, cond: CSR_EARLY, src: [CSR_2025, CSR_PAGE] },
  { ...b, from: '2025-10-26', src: [CSR_2025, CSR_PAGE] },
];
const SAPPHIRE_RULE = L('Since mid-2025 you can hold both Sapphire cards; the welcome bonus is generally once per card (Chase shows a pop-up during the application if you are not eligible).',
  '2025 年年中起两张 Sapphire 可以同时持有；开卡奖励基本上每张卡一辈子一次（不符合条件时，申请过程中 Chase 会弹窗提示）。',
  '2025 年年中起兩張 Sapphire 可以同時持有；首刷禮基本上每張卡一輩子一次（不符合資格時，申請過程中 Chase 會跳出提示）。');
// Freedom、Ink Cash / Unlimited 攒的也是 UR，但单独拿着只能当返现用：转点要合并到下面这几张卡
const POOL = L('On their own, points are worth 1¢ each (cash back); move them to a Sapphire Preferred / Reserve or Ink Business Preferred account to transfer to airline and hotel partners.',
  '单独用每点 1¢（等于返现）；把点数合并到 Sapphire Preferred / Reserve 或 Ink Business Preferred，才能转到航空、酒店伙伴。',
  '單獨使用每點 1¢（等於現金回饋）；把點數合併到 Sapphire Preferred / Reserve 或 Ink Business Preferred，才能轉到航空、飯店夥伴。');
const BIZ_524 = L("Business card: it doesn't add to your 5/24 count, but Chase still checks 5/24 when you apply.", '商业卡：不计入 5/24，但申请时 Chase 照样看 5/24。', '商務卡：不計入 5/24，但申請時 Chase 照樣看 5/24。');
const BIZ_CDW = L('Rental car coverage (primary when renting for business)', '租车险（因公租车是 primary，直接由卡赔）', '租車險（因公租車是 primary，直接由卡片理賠）');
const UA_ONLY = L('United purchases only: tickets, seats, inflight purchases, bag fees', '只限 United 的消费：机票、选座、机上消费、行李费', '只限 United 的消費：機票、選位、機上消費、行李費');
const UA_BOARDING = L('Priority boarding', '优先登机', '優先登機');
const UA_INFLIGHT = L('25% back on United inflight purchases (food, drinks, Wi-Fi)', 'United 机上消费（餐饮、Wi-Fi）返还 25%', 'United 機上消費（餐飲、Wi-Fi）回饋 25%');
const UA_AWARD = L('Expanded award availability on United flights', 'United 航班给持卡人多放里程票座位', 'United 航班給持卡人多釋出哩程票座位');
const SW_ONLY = L('Southwest purchases only', '只限西南航空的消费', '只限西南航空的消費');
const SW_BAG = L('First checked bag free for you and up to 8 others on the same reservation', '本人和同一订单最多 8 位同伴，第一件托运行李免费', '本人和同一訂單最多 8 位同行者，第一件託運行李免費');
const SW_CP = L('10,000 Companion Pass qualifying points each year', '每年送 10,000 Companion Pass 资格积分', '每年送 10,000 Companion Pass 資格點數');
const SW_INFLIGHT = L('25% back on inflight drinks and Wi-Fi', '机上饮料和 Wi-Fi 返还 25%', '機上飲料和 Wi-Fi 回饋 25%');
const SW_CP_TIP = L('Points from the card, including the welcome bonus, count toward the Companion Pass.', '刷卡攒的积分（含开卡奖励）都算 Companion Pass 的资格积分。', '刷卡累積的點數（含首刷禮）都算 Companion Pass 的資格點數。');
const SW_EARN_TIP = L('Before the 2025 changes it also earned 2x on Rapid Rewards hotel and car partners, local transit and commuting, and internet, cable, phone and select streaming; these may have changed (to be confirmed).',
  '2025 年改版前还有：Rapid Rewards 合作的酒店和租车、市内交通和通勤、网费有线电视电话费和指定流媒体各 2x；改版后可能变了，待确认。',
  '2025 年改版前還有：Rapid Rewards 合作的飯店和租車、市內交通和通勤、網路有線電視電信費和指定串流服務各 2x；改版後可能變了，待確認。');
const FOURTH_NIGHT = L('Fourth night free on reward stays of 4 nights or more', '用积分订 4 晚以上，第 4 晚免费', '用點數訂 4 晚以上，第 4 晚免費');
const MAR_SILVER = L('Marriott Bonvoy Silver Elite status', '万豪银卡会籍', '萬豪銀卡會籍');
const FNR_EXPIRES = L('Free night certificates expire one year after they are issued.', '免费房晚券发出后一年内要用掉。', '免費住宿券發出後一年內要用掉。');
const COBRAND_INSTACART = 'https://www.instacart.com/p/chase-cobrands';
const COBRAND_DOORDASH = 'https://help.doordash.com/en-us/consumers/article/chase-partnership';
// 官网逐一列名的本地产品；不把联名优惠套给没有列名的 Ritz-Carlton 或 United。
const COBRAND_CARDS = new Set(['chase-marriott-boundless', 'chase-marriott-bold', 'chase-ihg-premier', 'chase-ihg-traveler', 'chase-hyatt', 'chase-southwest-plus', 'chase-southwest-priority', 'chase-aeroplan']);
// DoorDash 的适用范围比 Instacart 这项更广；官方排除 Amazon、Instacart、DoorDash 联名卡。
const DOORDASH_COBRAND_CARDS = new Set([...COBRAND_CARDS, 'chase-united-explorer', 'chase-united-quest', 'chase-ritz-carlton']);
/** @returns {BenefitDef} */
const coBrandInstacart = () => ({
  key: 'instacart', name: L('Instacart monthly credit', 'Instacart 每月额度', 'Instacart 每月額度'), value: 10, period: 'month',
  from: '2025-05-01', until: '2027-12-31', enroll: true, holder: 'primary',
  note: L('Activate with the eligible card and keep Instacart+. One retailer, one order of $10 or more each month; unused value expires. Excludes taxes, fees, tips and Uber Eats restaurant orders. Primary-card benefit, one offer per household; product changes forfeit it.',
    '用合格卡激活并保持 Instacart+；每月限向一家零售商的一笔至少 $10 订单，用不完作废。不含税费、小费及 Uber Eats 餐厅订单。主卡权益，每户限一份，转卡后失效。',
    '以合格卡片啟用並維持 Instacart+；每月限向一家零售商的一筆至少 $10 訂單，未用完作廢。不含稅費、小費及 Uber Eats 餐廳訂單。正卡權益，每戶限一份，轉卡後失效。'),
  src: [COBRAND_INSTACART],
});
/** @param {boolean} monthly @returns {BenefitDef} */
const coBrandDoorDash = monthly => ({
  key: monthly ? 'doordashMonthly' : 'doordash',
  name: monthly ? L('DoorDash monthly non-restaurant promo', 'DoorDash 每月非餐厅优惠', 'DoorDash 每月非餐廳優惠')
    : L('DoorDash quarterly non-restaurant promo', 'DoorDash 每季非餐厅优惠', 'DoorDash 每季非餐廳優惠'),
  // 资格窗口不是优惠生效日；先从官方明确标注的 2026-10-01 版本起收录，不反造早期额度。
  value: 10, period: monthly ? 'month' : 'quarter', from: '2026-10-01', until: '2027-12-31', prior: true,
  who: 'cohort', enroll: true, holder: 'account', optGroup: 'doordashActivation',
  cond: monthly ? L('First activated the eligible DashPass benefit September 1, 2026–December 31, 2027; keep DashPass and pay with the enrolled card.',
    '首次激活合格 DashPass 福利的日期为 2026-09-01 至 2027-12-31，保持会员并用登记的卡付款。',
    '首次啟用合格 DashPass 福利的日期為 2026-09-01 至 2027-12-31，維持會員並以登錄的卡片付款。')
    : L('First activated the eligible DashPass benefit February 1, 2025–August 31, 2026; keep DashPass and pay with the enrolled card.',
      '首次激活合格 DashPass 福利的日期为 2025-02-01 至 2026-08-31，保持会员并用登记的卡付款。',
      '首次啟用合格 DashPass 福利的日期為 2025-02-01 至 2026-08-31，維持會員並以登錄的卡片付款。'),
  note: L('One eligible U.S. non-restaurant order per period; apply the promo at checkout. Subtotal only, excluding gift cards, taxes, fees and tips; unused value is forfeited, with no rollover or refund. Monthly and quarterly eligibility cannot both apply.',
    '每期限一笔合格的美国非餐厅订单，须结账时选用优惠。只抵小计，不含礼品卡、税费及小费；用不完作废，不结转、不退回。月度和季度资格不能同时适用。',
    '每期限一筆合格的美國非餐廳訂單，須結帳時選用優惠。只抵小計，不含禮品卡、稅費及小費；未用完作廢，不遞延、不退還。月度和季度資格不能同時適用。'),
  src: [COBRAND_DOORDASH],
});

/**
 * Global Entry / TSA PreCheck / NEXUS 的申请费：用过一次 4 年后才能再用（period '4y'），每张卡只是额度不一样
 * @param {number} value @returns {BenefitDef}
 */
const ge = value => ({
  key: 'ge', name: L('Global Entry / TSA PreCheck credit', 'Global Entry / TSA PreCheck 额度', 'Global Entry / TSA PreCheck 額度'), value, period: '4y',
  note: L(`Up to $${value} back on a Global Entry, TSA PreCheck or NEXUS application fee, once every 4 years.`,
    `每 4 年一次，最多 $${value}：付 Global Entry、TSA PreCheck 或 NEXUS 的申请费返还。`,
    `每 4 年一次，最多 $${value}：付 Global Entry、TSA PreCheck 或 NEXUS 的申請費回饋。`),
});

/** @type {readonly import('./catalog.js').Product[]} */
export const CARDS = Object.freeze([
  {
    id: 'chase-sapphire-reserve',
    issuer: 'chase',
    name: 'Chase Sapphire Reserve',
    short: 'Sapphire Reserve',
    nick: L('CSR', '蓝宝石 Reserve（CSR）', '藍寶石 Reserve（CSR）'),
    aliases: ['CSR'],
    network: 'visa',
    kind: 'personal',
    fee: 795,
    program: 'ur',
    face: ['#2a3550', '#0e1526'],
    earn: [
      { rate: 8, cats: ['portal'], portal: true, note: L('Everything booked through Chase Travel, including The Edit hotels', '通过 Chase Travel 订的所有旅行（含 The Edit 酒店）', '透過 Chase Travel 訂的所有旅遊（含 The Edit 飯店）') },
      { rate: 4, cats: ['flights', 'hotels'], note: L('Flights and hotels booked directly with the airline or hotel', '直接向航空公司、酒店订的机票和住宿', '直接向航空公司、飯店訂的機票和住宿') },
      { rate: 3, cats: ['dining'], note: L('Restaurants worldwide, including takeout and eligible delivery', '全球的餐厅（含外带和符合条件的外送）', '全球的餐廳（含外帶和符合資格的外送）') },
      { rate: 1, cats: ['other'], note: L('Everything else: since the 2025 refresh, other travel (car rentals, transit, parking) is 1x too', '其他所有消费：2025 年改版后，租车、交通、停车这些别的旅行也只有 1x', '其他所有消費：2025 年改版後，租車、交通、停車這些其他旅遊也只有 1x') },
    ],
    benefits: [
      {
        key: 'travel', name: L('Travel credit', '旅行额度', '旅遊額度'), value: 300, period: 'statementYear', holder: 'account',
        note: L('Up to $300 in automatic credits for eligible travel purchases, shared across the account; credited purchases earn no points. The first period ends at the first statement after the account anniversary, then resets every 12 billing cycles. Check Chase for the exact reset and available credit.',
          '合格旅行消费自动返还最多 $300，整个账户共用；获返还的消费不攒点。首期至开户周年后的首个账单日，之后每 12 个账单周期重置；确切重置日和可用额度以 Chase 为准。',
          '合格旅遊消費自動回饋最多 $300，整個帳戶共用；獲回饋的消費不累積點數。首期至開戶週年後的首個帳單日，之後每 12 個帳單週期重置；確切重置日和可用額度以 Chase 為準。'),
        src: ['https://www.chase.com/sapphirereserve/rewardsagreement'],
      },
      // 拿不准是「一个自然年里随时两笔」还是「上下半年各一笔」：先按自然年 $500 记，tips 里写了待核对
      ...csr2025({
        key: 'edit', name: L('The Edit hotel credit', 'The Edit 酒店额度', 'The Edit 飯店額度'), value: 500, period: 'year',
        note: L('Prepaid stays of 2+ nights at The Edit hotels booked through Chase Travel: up to $250 back per booking, two bookings a calendar year.',
          '通过 Chase Travel 预付订 The Edit 的酒店（至少住 2 晚）：每笔最多返还 $250，每个自然年两笔。',
          '透過 Chase Travel 預付訂 The Edit 的飯店（至少住 2 晚）：每筆最多回饋 $250，每個日曆年兩筆。'),
      }),
      // 只有 2026 年：from / until 卡住这一年，2027 年起福利页自动不再列
      {
        key: 'selectHotel', name: L('2026 select hotel credit', '2026 年指定酒店额度', '2026 年指定飯店額度'), value: 250, period: 'year', from: '2026-01-01', until: '2026-12-31',
        note: L('2026 only: prepaid stays of 2+ nights through Chase Travel at IHG, Montage, Pendry, Omni, Virgin, Minor or Pan Pacific hotels.',
          '只有 2026 年：通过 Chase Travel 预付订 IHG、Montage、Pendry、Omni、Virgin、Minor、Pan Pacific 旗下的酒店（住 2 晚以上）返还。',
          '只有 2026 年：透過 Chase Travel 預付訂 IHG、Montage、Pendry、Omni、Virgin、Minor、Pan Pacific 旗下的飯店（住 2 晚以上）回饋。'),
      },
      ...csr2025({
        key: 'dining', name: L('Exclusive Tables dining credit', 'Exclusive Tables 餐厅额度', 'Exclusive Tables 餐廳額度'), value: 150, period: 'half',
        note: L('Up to $150 Jan–Jun and again Jul–Dec at restaurants in the Sapphire Reserve Exclusive Tables program (listed on OpenTable).',
          '1–6 月、7–12 月各最多 $150：在 Sapphire Reserve Exclusive Tables 的餐厅吃饭返还（餐厅名单在 OpenTable 上）。',
          '1–6 月、7–12 月各最多 $150：在 Sapphire Reserve Exclusive Tables 的餐廳用餐回饋（餐廳名單在 OpenTable 上）。'),
      }),
      ...csr2025({
        key: 'stubhub', name: L('StubHub credit', 'StubHub 额度', 'StubHub 額度'), value: 150, period: 'half', enroll: true, until: '2027-12-31',
        note: L('Up to $150 Jan–Jun and again Jul–Dec on tickets from StubHub or viagogo; activate in your Chase account first. Through 2027.',
          '1–6 月、7–12 月各最多 $150：在 StubHub 或 viagogo 买票返还；要先在 Chase 账户里激活。到 2027 年底。',
          '1–6 月、7–12 月各最多 $150：在 StubHub 或 viagogo 買票回饋；要先在 Chase 帳戶裡啟用。到 2027 年底。'),
      }),
      ...csr2025({
        key: 'lyft', name: L('Lyft credit', 'Lyft 额度', 'Lyft 額度'), value: 10, period: 'month', until: '2027-09-30',
        note: L('$10 of Lyft in-app credit each month while this card is your Lyft payment method. Through Sep 2027.',
          '每月 $10 的 Lyft App 内额度：要把这张卡设成 Lyft 的付款方式。到 2027 年 9 月。',
          '每月 $10 的 Lyft App 內額度：要把這張卡設成 Lyft 的付款方式。到 2027 年 9 月。'),
      }),
      ...csr2025({
        key: 'peloton', name: L('Peloton credit', 'Peloton 额度', 'Peloton 額度'), value: 10, period: 'month', enroll: true, until: '2027-12-31',
        note: L('Up to $10 back each month on a Peloton membership; activate first. Through 2027.',
          '每月最多 $10：付 Peloton 会员费返还；要先激活。到 2027 年底。',
          '每月最多 $10：付 Peloton 會員費回饋；要先啟用。到 2027 年底。'),
      }),
      // 更早还有一项每月 $5 的 App 额度，和这条餐厅优惠不是同一个规则、条款没核实：prior，不倒填
      {
        key: 'doordash', name: L('DoorDash restaurant promo', 'DoorDash 餐厅优惠', 'DoorDash 餐廳優惠'), value: 5, period: 'month', from: '2025-02-01', until: '2026-09-30', prior: true, src: [DD_2024, DD_HELP],
        note: L('$5 off one restaurant order each month, with the DashPass that comes with the card.',
          '每月一张 $5 的 DoorDash 餐厅订单优惠（要用卡送的 DashPass）。',
          '每月一張 $5 的 DoorDash 餐廳訂單優惠（要用卡片送的 DashPass）。'),
      },
      {
        key: 'doordash', name: L('DoorDash monthly promo', 'DoorDash 每月订单优惠', 'DoorDash 每月訂單優惠'), value: 15, period: 'month', from: '2026-10-01', until: '2029-12-31', src: [DD_HELP, CSR_PAGE],
        note: L('$15 off one eligible DoorDash order each month with the DashPass that comes with the card; pay with this card. Excludes taxes, fees and tips; unused value does not roll over. Through 2029.',
          '每月一张 $15 的 DoorDash 合格订单优惠（要用卡送的 DashPass，用本卡付款）；不含税费、小费，当月没用完不累积。到 2029 年底。',
          '每月一張 $15 的 DoorDash 合格訂單優惠（要用卡片送的 DashPass，以本卡付款）；不含稅費、小費，當月沒用完不累積。到 2029 年底。'),
      },
      {
        key: 'doordashRetail', name: L('DoorDash grocery & retail promos', 'DoorDash 超市和零售优惠', 'DoorDash 超市和零售優惠'), value: 20, period: 'month', from: '2024-08-01', until: '2029-12-31', src: [DD_2024, DD_HELP],
        note: L('Two $10-off promos each month for non-restaurant orders (grocery, convenience, retail), with DashPass. Through 2029.',
          '每月两张 $10 的优惠，用在非餐厅的订单（超市、便利店、零售），要有 DashPass。到 2029 年底。',
          '每月兩張 $10 的優惠，用在非餐廳的訂單（超市、便利商店、零售），要有 DashPass。到 2029 年底。'),
      },
      ge(120),
    ],
    perks: [
      L('Priority Pass Select and Chase Sapphire Lounge access, each with up to two guests', 'Priority Pass Select 和 Chase Sapphire 休息室（各可带两位客人）', 'Priority Pass Select 和 Chase Sapphire 貴賓室（各可帶兩位同行者）'),
      L('Points Boost: up to 2¢ a point on select flights and hotels in Chase Travel', 'Points Boost：在 Chase Travel 订部分机票、酒店，每点最多值 2¢', 'Points Boost：在 Chase Travel 訂部分機票、飯店，每點最多值 2¢'),
      L('Complimentary Apple TV and Apple Music subscriptions through Jun 22, 2027 (activate first)', '送 Apple TV 和 Apple Music 订阅，到 2027 年 6 月 22 日（要先激活）', '送 Apple TV 和 Apple Music 訂閱，到 2027 年 6 月 22 日（要先啟用）'),
      statusPerk(DASHPASS),
      statusPerk(L('IHG One Rewards Platinum Elite status through 2027', 'IHG 白金会籍（到 2027 年底）', 'IHG 白金會籍（到 2027 年底）')),
      statusPerk(L('Spend $75,000 in a calendar year: Southwest A-List status, a $500 Southwest credit through Chase Travel, IHG Diamond Elite status and a $250 The Shops at Chase credit',
        '一个自然年消费满 $75,000：西南航空 A-List 会籍、通过 Chase Travel 用的 $500 西南航空额度、IHG 钻石会籍、$250 The Shops at Chase 额度',
        '一個日曆年消費滿 $75,000：西南航空 A-List 會籍、透過 Chase Travel 使用的 $500 西南航空額度、IHG 鑽石會籍、$250 The Shops at Chase 額度')),
      coverPerk(L('Primary rental car coverage; trip cancellation, trip delay, lost luggage and emergency evacuation coverage', '租车险是 primary（直接由卡赔）；行程取消、延误、行李遗失、紧急医疗撤离保险', '租車險是 primary（直接由卡片理賠）；行程取消、延誤、行李遺失、緊急醫療後送保險')),
      NO_FTF,
    ],
    // 写明了期限的：卡片页放在不收起的「限时活动」里，过了 until 不显示
    timed: [
      { text: L('Cards opened before Jun 23, 2025: points earned before Oct 26, 2025 still get 1.5¢ in Chase Travel until Oct 26, 2027; points earned later use Points Boost.',
          '2025 年 6 月 23 日前开的卡：2025 年 10 月 26 日前攒的点，到 2027 年 10 月 26 日前在 Chase Travel 照样每点 1.5¢；之后攒的点改用 Points Boost。',
          '2025 年 6 月 23 日前開的卡：2025 年 10 月 26 日前累積的點數，到 2027 年 10 月 26 日前在 Chase Travel 照樣每點 1.5¢；之後累積的點數改用 Points Boost。'), until: '2027-10-26' },
      { text: L('Eligible Lyft rides earn 5x through Sep 30, 2027.', '合格的 Lyft 打车到 2027 年 9 月 30 日都是 5x。', '合格的 Lyft 叫車到 2027 年 9 月 30 日都是 5x。'), until: '2027-09-30' },
    ],
    tips: [
      SAPPHIRE_RULE,
      L('Each authorized user costs $195 a year.', '每张附属卡（AU）一年 $195。', '每張附卡一年 $195。'),
      L('To stop paying $795 without losing points, product change to the Sapphire Preferred or a Freedom card instead of closing.',
        '不想付 $795 年费：降级成 Sapphire Preferred 或 Freedom，不要直接关卡（点数和信用记录都留着）。',
        '不想付 $795 年費：降級成 Sapphire Preferred 或 Freedom，不要直接停卡（點數和信用紀錄都留著）。'),
    ],
    changes: [
      { date: '2024-08-01', what: L('Added two $10 DoorDash promos each month for non-restaurant orders.', '新增每月两张 $10 的 DoorDash 非餐厅订单优惠。', '新增每月兩張 $10 的 DoorDash 非餐廳訂單優惠。') },
      { date: '2025-02-01', what: L('Monthly DoorDash restaurant promo: $5 off one restaurant order.', '每月 DoorDash 餐厅优惠：一笔餐厅订单减 $5。', '每月 DoorDash 餐廳優惠：一筆餐廳訂單折抵 $5。') },
      { date: '2026-10-01', what: L('The $5 restaurant promo was replaced by $15 off one eligible DoorDash order each month.', '每月 $5 餐厅优惠改为一笔合格 DoorDash 订单减 $15。', '每月 $5 餐廳優惠改為一筆合格 DoorDash 訂單折抵 $15。') },
      { date: '2025-06-23', what: L('Refresh: new applications pay a $795 annual fee; accounts that applied earlier move to $795 at the first account anniversary after October 26, 2025. Added The Edit, Exclusive Tables dining, StubHub, Lyft and Peloton credits; cardmembers who applied earlier have them from October 26, 2025.',
        '改版：新申请年费为 $795；此前申请的账户于 2025 年 10 月 26 日之后的第一个开户周年日起改为 $795。新增 The Edit、Exclusive Tables 餐厅、StubHub、Lyft、Peloton 额度，此前申请的持卡人自 2025 年 10 月 26 日起享有。',
        '改版：新申請年費為 $795；先前申請的帳戶於 2025 年 10 月 26 日之後的第一個開戶週年日起改為 $795。新增 The Edit、Exclusive Tables 餐廳、StubHub、Lyft、Peloton 額度，先前申請的持卡人自 2025 年 10 月 26 日起享有。') },
    ],
    // 待确认：会影响现在怎么用的缺口，卡片页写在对应项目旁边
    pending: [
      { on: 'benefit:edit', text: L("whether it is two uses any time in the year or one per half-year",
        "一年里随时用两笔，还是上下半年各一笔",
        "一年裡隨時用兩筆，還是上下半年各一筆") },
    ],
    sources: ['https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve', CSR_2025, DD_HELP, DD_2024],
    asOf: '2026-06',
  },
  {
    id: 'chase-sapphire-preferred',
    issuer: 'chase',
    name: 'Chase Sapphire Preferred Card',
    bank: 'JPMorgan Chase Bank, N.A.',
    short: 'Sapphire Preferred',
    nick: L('CSP', '蓝宝石 Preferred（CSP）', '藍寶石 Preferred（CSP）'),
    aliases: ['CSP'],
    network: 'visa',
    kind: 'personal',
    fee: 95,
    program: 'ur',
    face: ['#3d6db4', '#1c3d72'],
    earn: [
      { rate: 5, cats: ['portal'], portal: true, note: L('Chase Travel purchases; the first $100 of hotel purchases credited annually earn no points. FROSCH bookings earn 2x instead.', 'Chase Travel 消费；每年获返还的前 $100 酒店消费不攒点，FROSCH 预订只得 2x。', 'Chase Travel 消費；每年獲回饋的前 $100 飯店消費不累積點數，FROSCH 預訂只得 2x。'), src: ['https://www.chase.com/sapphirepreferred/rewardsagreement'] },
      { rate: 3, cats: ['dining'], note: DINING },
      { rate: 3, cats: ['onlineGrocery'], note: L('Online grocery orders, excluding Target, Walmart and wholesale clubs', '网上买菜（不含 Target、Walmart 和会员店）', '線上買菜（不含 Target、Walmart 和倉儲量販店）') },
      { rate: 3, cats: ['streaming'], note: STREAMING },
      { rate: 2, cats: ['travel', 'transit'], note: L('All other travel: flights, hotels, car rentals, transit, rideshare, parking, tolls', '其他旅行：机票、酒店、租车、公共交通、打车、停车、过路费', '其他旅遊：機票、飯店、租車、大眾運輸、叫車、停車、通行費') },
      { rate: 1, cats: ['other'] },
      { rate: 3, cats: ['gas', 'ev'], note: L('Since June 15, 2026, for new and existing cardmembers; merchant category coding applies.', '2026-06-15 起适用于新老持卡人；须符合加油或电动车充电商户分类。', '2026-06-15 起適用於新舊持卡人；須符合加油或電動車充電商家分類。'), src: ['https://media.chase.com/news/Meet-the-New-Chase-Sapphire-Preferred'] },
      { rate: 3, cats: ['travel'], portal: true, note: L('Since June 15, 2026: vacation homes booked directly with Airbnb, Vrbo, Plum Guide, HomeAway, Homestay.com or Vacasa. Chase Travel bookings earn 5x.', '2026-06-15 起：直接通过 Airbnb、Vrbo、Plum Guide、HomeAway、Homestay.com 或 Vacasa 订度假屋；通过 Chase Travel 订得 5x。', '2026-06-15 起：直接透過 Airbnb、Vrbo、Plum Guide、HomeAway、Homestay.com 或 Vacasa 訂度假屋；透過 Chase Travel 訂得 5x。'), src: ['https://media.chase.com/news/Meet-the-New-Chase-Sapphire-Preferred'] },
    ],
    benefits: [
      {
        key: 'hotel', name: L('Chase Travel hotel credit', 'Chase Travel 酒店额度', 'Chase Travel 飯店額度'), value: 50, period: 'statementYear',
        until: '2026-06-14', src: ['https://media.chase.com/news/Meet-the-New-Chase-Sapphire-Preferred', 'https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0551_Web.pdf?CID=MKT3'],
        note: L('Up to $50 in hotel statement credits through Chase Travel. The first annual period ends at the first statement after the account anniversary, then resets every 12 billing cycles; credited purchases earn no points.',
          '通过 Chase Travel 订酒店最多返还 $50。首期至开户周年后的首个账单日，之后每 12 个账单周期重置；获返还的消费不攒点。',
          '透過 Chase Travel 訂飯店最多回饋 $50。首期至開戶週年後的首個帳單日，之後每 12 個帳單週期重置；獲回饋的消費不累積點數。'),
      },
      {
        key: 'hotel', name: L('Chase Travel hotel credit', 'Chase Travel 酒店额度', 'Chase Travel 飯店額度'), value: 100, period: 'statementYear', from: '2026-06-15',
        src: ['https://media.chase.com/news/Meet-the-New-Chase-Sapphire-Preferred', 'https://www.chase.com/sapphirepreferred/rewardsagreement'],
        note: L('Automatic credit for prepaid Chase Travel hotel bookings; credited purchases earn no points. The first period ends at the first statement after the account anniversary, then resets every 12 billing cycles. Check Chase for the exact reset and available credit.', '通过 Chase Travel 预付酒店自动返还，获返还的消费不攒点。首期至开户周年后的首个账单日，之后每 12 个账单周期重置；确切重置日和可用额度以 Chase 为准。', '透過 Chase Travel 預付飯店自動回饋，獲回饋的消費不累積點數。首期至開戶週年後的首個帳單日，之後每 12 個帳單週期重置；確切重置日和可用額度以 Chase 為準。'),
      },
      {
        ...ge(120), from: '2026-06-15',
        src: ['https://media.chase.com/news/Meet-the-New-Chase-Sapphire-Preferred', 'https://www.chase.com/personal/credit-cards/offerdetails/chasesapphire'],
        note: L('One credit up to $120 every four years for the first Global Entry, TSA PreCheck or NEXUS fee paid with this card, including an authorized user. Pay DHS or an eligible authorized provider directly; application assistance services do not qualify. No activation required.', '每 4 年一次，首次用本卡支付 Global Entry、TSA PreCheck 或 NEXUS 申请费最多返 $120，附属卡付款也算。须直接付给 DHS 或符合条件的授权机构，代办服务不算；不需激活。', '每 4 年一次，首次用本卡支付 Global Entry、TSA PreCheck 或 NEXUS 申請費最多回饋 $120，附卡付款也算。須直接付給 DHS 或符合資格的授權機構，代辦服務不算；不需啟用。'),
      },
      {
        key: 'doordash', name: L('DoorDash non-restaurant promo', 'DoorDash 非餐厅订单优惠', 'DoorDash 非餐廳訂單優惠'), value: 10, period: 'month', from: '2024-08-01', enroll: true,
        src: ['https://media.chase.com/news/chase-doordash-benefits', 'https://www.chase.com/personal/credit-cards/offerdetails/chasesapphire'],
        note: L('While enrolled in complimentary Sapphire Preferred DashPass, select the promo at checkout on one eligible U.S. non-restaurant order each calendar month and pay with the enrolled card. Subtotal only; unused value is forfeited, no rollover, gift cards excluded. Product changes forfeit the offer.', '先激活本卡免费 DashPass，每自然月一笔美国合格非餐厅订单，结账时选优惠并用登记的卡付款。只抵商品小计，余值作废、不结转，不含礼品卡；转卡失去此优惠。', '先啟用本卡免費 DashPass，每曆月一筆美國合格非餐廳訂單，結帳時選優惠並用登錄的卡片付款。只折抵商品小計，餘額作廢、不遞延，不含禮物卡；轉卡失去此優惠。'),
      },
    ],
    perks: [
      L('10% anniversary bonus discontinued: applications before June 15, 2026 retain the bonus on eligible purchases through October 1, 2026, paid by January 31, 2027; applications on or after June 15 receive none.', '周年 10% 积分已停止：2026-06-15 前申请的卡，合格消费计算至 2026-10-01，最晚 2027-01-31 发放；6 月 15 日起申请的没有此福利。', '週年 10% 點數已停止：2026-06-15 前申請的卡片，合格消費計算至 2026-10-01，最晚 2027-01-31 發放；6 月 15 日起申請的沒有此福利。'),
      L('Points Boost: up to 1.5¢ a point on select flights and hotels in Chase Travel', 'Points Boost：在 Chase Travel 订部分机票、酒店，每点最多值 1.5¢', 'Points Boost：在 Chase Travel 訂部分機票、飯店，每點最多值 1.5¢'),
      statusPerk(L('Activate complimentary DashPass with this card by December 31, 2029; membership lasts through that date or at least 12 months, whichever is longer. Eligible orders must use the enrolled card; U.S. activation required.', '2029-12-31 前用本卡激活免费 DashPass，会员至该日或至少 12 个月（取较长者）；合格订单须用登记的卡付款，限美国激活。', '2029-12-31 前用本卡啟用免費 DashPass，會員至該日或至少 12 個月（取較長者）；合格訂單須用登錄的卡片付款，限美國啟用。')),
      coverPerk(L('Rental car coverage is generally primary (up to $60,000); in the U.S., New York residents with personal auto insurance have secondary coverage. Trip cancellation, trip delay and baggage delay coverage also apply; terms and exclusions apply.', '租车险一般是 primary，最高 $60,000；纽约居民在美国境内有个人车险时为 secondary。另有行程取消、延误、行李延误保险，须符合条款及除外条件。', '租車險通常是 primary，最高 $60,000；紐約居民在美國境內有個人車險時為 secondary。另有行程取消、延誤、行李延誤保險，須符合條款及除外條件。')),
      coverPerk(L('Purchase protection: generally 120 days, $500 per item (New York: 90 days). Extended warranty adds one year to eligible U.S. warranties of three years or less, up to four years from purchase; exclusions apply.', '购物保障一般为购买后 120 天、每件 $500（纽约为 90 天）；合格的 3 年或以下美国保修延长 1 年，自购买日起最多 4 年，须符合除外条件。', '購物保障通常為購買後 120 天、每件 $500（紐約為 90 天）；合格的 3 年或以下美國保固延長 1 年，自購買日起最多 4 年，須符合除外條件。')),
      NO_FTF,
      coverPerk(L('Since June 15, 2026: emergency evacuation and transportation services up to $100,000 for covered trips lasting 5–60 days and more than 100 miles from home, paid at least partly with this card or its rewards. The service provider must authorize and arrange services in advance; local first-responder transport is excluded. This is a service benefit, not insurance.', '2026-06-15 起：合格行程须为 5–60 天、离家超过 100 英里，且至少部分用本卡或其积分支付，紧急撤离及运输服务最高 $100,000。须由服务商事先批准并安排，不含当地急救运输；这是服务权益，不是保险。', '2026-06-15 起：合格旅程須為 5–60 天、離家超過 100 英里，且至少部分用本卡或其點數支付，緊急撤離及運輸服務最高 $100,000。須由服務商事先核准並安排，不含當地急救運輸；這是服務權益，不是保險。')),
      L('Primary cardmembers: activate one complimentary year of Apple TV on Chase.com or the Chase app by December 31, 2026. Existing direct Apple subscriptions pause and later resume at the then-current price; eligible Apple One subscribers instead get an $8 monthly discount, subject to change. Card must remain eligible.', '主卡人须在 2026-12-31 前到 Chase 官网或 App 激活一年免费 Apple TV；原有直接向 Apple 订阅的付费计划暂停，之后按当时价格恢复。符合条件的 Apple One 改为每月减 $8，金额可变；须继续持有合格卡。', '正卡持卡人須在 2026-12-31 前到 Chase 官網或 App 啟用一年免費 Apple TV；原有直接向 Apple 訂閱的付費方案暫停，之後依當時價格恢復。符合資格的 Apple One 改為每月減 $8，金額可變；須繼續持有合格卡片。'),
      L('Peloton: April 1, 2025–December 31, 2027, 5x total on eligible U.S. equipment/accessory purchases over $150 directly from Peloton, up to $5,000 total purchases across the promotion (25,000 points). Excludes apparel, gift cards and Truemed HSA/FSA checkout; purchases must post by the deadline.', 'Peloton：2025-04-01 至 2027-12-31，直接向 Peloton 购买超过 $150 的合格美国器材及配件得合计 5x；整个活动合计消费上限 $5,000（25,000 点），不是年度上限。不含服装、礼品卡及 Truemed HSA/FSA 结账，须在截止日前入账。', 'Peloton：2025-04-01 至 2027-12-31，直接向 Peloton 購買超過 $150 的合格美國器材及配件得合計 5x；整個活動合計消費上限 $5,000（25,000 點），不是年度上限。不含服裝、禮物卡及 Truemed HSA/FSA 結帳，須在截止日前入帳。'),
      L('Through September 30, 2027: 5x total on eligible Lyft app purchases, including rideshare, bikes/scooters and memberships; excludes gift cards, car rentals, vehicle service centers and miscellaneous fees.', '至 2027-09-30：通过 Lyft App 的合格打车、自行车及滑板车、会员消费合计 5x；不含礼品卡、租车、车辆服务中心和杂费。', '至 2027-09-30：透過 Lyft App 的合格叫車、自行車及滑板車、會員消費合計 5x；不含禮物卡、租車、車輛服務中心和雜費。'),
      coverPerk(L("Travel accident insurance up to $500,000; lost luggage up to $3,000 per traveler (New York: $2,000 per bag and $10,000 per trip for all travelers).",
        "旅行意外险最高 $500,000；行李遗失每位旅客最高 $3,000（纽约另有每件 $2,000、每程合计 $10,000 的上限）。",
        "旅遊意外險最高 $500,000；行李遺失每位旅客最高 $3,000（紐約另有每件 $2,000、每程合計 $10,000 的上限）。")),
      L("Travel and emergency assistance and roadside assistance: referrals and dispatch; you pay for the services.",
        "旅行紧急援助、道路救援：帮忙转介和派遣，服务费用自己付。",
        "旅遊緊急援助、道路救援：協助轉介和派遣，服務費用自付。"),
    ],
    timed: [
      { text: L("Cards opened before Jun 23, 2025: points earned before Oct 26, 2025 still get 1.25¢ in Chase Travel until Oct 26, 2027 (this transition is to be confirmed).",
          "2025 年 6 月 23 日前开的卡：2025 年 10 月 26 日前攒的点，到 2027 年 10 月 26 日前在 Chase Travel 照样每点 1.25¢（这项过渡安排待确认）。",
          "2025 年 6 月 23 日前開的卡：2025 年 10 月 26 日前累積的點數，到 2027 年 10 月 26 日前在 Chase Travel 照樣每點 1.25¢（這項過渡安排待確認）。"), until: '2027-10-26' },
    ],
    tips: [
      L('Combine eligible UR points here to transfer to travel partners. Most partners are 1:1; World of Hyatt is 4:3 for all Preferred cardmembers from October 1, 2026. Transfers are final, in 1,000-point increments.', '合并合格 UR 积分到本卡可转旅行伙伴。大多数为 1:1；2026-10-01 起所有 Preferred 持卡人转凯悦为 4:3。以 1,000 点为单位，转出不可撤销。', '合併合格 UR 點數到本卡可轉旅遊夥伴。大多數為 1:1；2026-10-01 起所有 Preferred 持卡人轉凱悅為 4:3。以 1,000 點為單位，轉出不可撤銷。'),
      L('An application for this card is unavailable if you already have this same card open; see the issuer rules and current application terms.', '现在已持有同一款卡时不可再申请此卡；详见发卡行规则及当前申请条款。', '目前已持有同款卡片時不可再申請此卡；詳見發卡機構規則及目前申請條款。'),
      L("Don't want the fee anymore? Product change to Freedom Unlimited or Freedom Flex instead of closing.", '不想付年费：降级成 Freedom Unlimited 或 Freedom Flex，不要直接关卡。', '不想付年費：降級成 Freedom Unlimited 或 Freedom Flex，不要直接停卡。'),
    ],
    changes: [
      { date: '2024-08-01', what: L('Monthly $10 non-restaurant DoorDash promo introduced for activated Preferred DashPass memberships.', '已激活 Preferred DashPass 的会员新增每月 $10 非餐厅订单优惠。', '已啟用 Preferred DashPass 的會員新增每月 $10 非餐廳訂單優惠。') },
      { date: '2026-06-15', what: L('New and existing cardmembers: hotel credit $50 to $100; $120 trusted-traveler credit every four years, Apple TV activation offer, 3x gas/EV and select vacation homes, and emergency evacuation coverage added. Annual fee remains $95. Anniversary bonus ends with a transition for earlier applications.', '新老持卡人：酒店额度 $50 升至 $100，新增每 4 年 $120 通关申请费额度、Apple TV 激活福利、加油及充电和指定度假屋 3x、紧急撤离保障。年费仍为 $95；周年积分停止，较早申请的有过渡安排。', '新舊持卡人：飯店額度 $50 升至 $100，新增每 4 年 $120 通關申請費額度、Apple TV 啟用福利、加油及充電和指定度假屋 3x、緊急撤離保障。年費仍為 $95；週年點數停止，較早申請的有過渡安排。') },
      { date: '2026-10-01', what: L('Earlier Preferred cardmembers move from Hyatt 1:1 to 4:3; applications from June 15, 2026 already used 4:3. Eligible purchases through October 1 retain the final 10% anniversary bonus, to be awarded by January 31, 2027.', '较早的 Preferred 持卡人转凯悦由 1:1 改为 4:3；2026-06-15 起申请的已提前适用。合格消费计算至 10 月 1 日的最后一笔周年 10% 积分，最晚 2027-01-31 发放。', '較早的 Preferred 持卡人轉凱悅由 1:1 改為 4:3；2026-06-15 起申請的已提前適用。合格消費計算至 10 月 1 日的最後一筆週年 10% 點數，最晚 2027-01-31 發放。') },
      { date: '2026-12-13', what: L('Catalog clarification: evacuation services require a 5–60-day covered trip more than 100 miles from home and prior provider authorization and arrangement; local first responders are excluded. The $100,000 limit is unchanged.', '资料补充：紧急撤离服务须为 5–60 天、离家超过 100 英里的合格行程，并由服务商事先批准及安排；不含当地急救运输。$100,000 上限不变。', '資料補充：緊急撤離服務須為 5–60 天、離家超過 100 英里的合格旅程，並由服務商事先核准及安排；不含當地急救運輸。$100,000 上限不變。') },
    ],
    // 待确认：会影响现在怎么用的缺口，卡片页写在对应项目旁边
    pending: [
      { on: 'perks', text: L("the full policy conditions and exclusions for the insurance perks",
        "保险类权益的完整保单条件和除外条款",
        "保險類權益的完整保單條件和除外條款") },
    ],
    sources: ['https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred', 'https://www.chase.com/sapphire-cards/personal/preferred', 'https://www.chase.com/personal/credit-cards/offerdetails/chasesapphire', 'https://www.chase.com/sapphirepreferred/rewardsagreement', 'https://www.chase.com/personal/credit-cards/rewards-category-faq', 'https://media.chase.com/news/Meet-the-New-Chase-Sapphire-Preferred', 'https://media.chase.com/news/chase-doordash-benefits', 'https://help.doordash.com/en-us/consumers/article/chase-partnership', 'https://www.chasebenefits.com/sapphirepreferred2', 'https://static.chasecdn.com/content/services/structured-document/document.en.pdf/card/benefits-center/product-benefits-guide-pdf/BGC11387_v2.pdf', 'https://www.chasebenefits.com/K113-012/pdf/BGC11599.pdf'],
    asOf: '2026-12',
  },
  {
    id: 'chase-freedom-unlimited',
    issuer: 'chase',
    name: 'Chase Freedom Unlimited',
    bank: 'JPMorgan Chase Bank, N.A.',
    short: 'Freedom Unlimited',
    aliases: ['CFU'],
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'ur',
    face: ['#4c8ed8', '#1f57a3'],
    earn: [
      { rate: 5, cats: ['portal'], portal: true, note: L('Chase Travel card-paid purchases only; FROSCH and the points-paid portion are excluded.', '仅 Chase Travel 用卡支付的消费；不含 FROSCH 或积分支付部分。', '僅 Chase Travel 用卡支付的消費；不含 FROSCH 或點數支付部分。'), src: ['https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0509_Web.pdf'] },
      { rate: 3, cats: ['dining'], note: DINING },
      { rate: 3, cats: ['drugstores'], note: DRUGSTORES },
      { rate: 1.5, cats: ['other'] },
    ],
    benefits: [
      {
        key: 'doordash', name: L('DoorDash non-restaurant discount', 'DoorDash 非餐厅订单优惠', 'DoorDash 非餐廳訂單優惠'), value: 10, period: 'quarter',
        from: '2024-08-01', until: '2029-12-31', who: 'promo', enroll: true,
        cond: L('Activate the card-linked DashPass benefit and keep DashPass active; pay with the enrolling card. U.S. only.', '先激活本卡 DashPass 福利并保持会员有效，用登记的卡付款；仅限美国。', '先啟用本卡 DashPass 福利並保持會員有效，用登錄的卡片付款；僅限美國。'),
        note: L('One eligible non-restaurant order per person per calendar quarter; select the discount at checkout. Unused value expires; excludes fees, tax, tips and gift cards.', '每人每自然季度一笔合格非餐厅订单，结账时选择优惠；未用金额不结转，不含费用、税、小费和礼品卡。', '每人每曆季一筆合格非餐廳訂單，結帳時選擇優惠；未用金額不遞延，不含費用、稅、小費和禮物卡。'),
        src: ['https://www.chase.com/digital/resources/terms-of-use/freedom-doordash.html', 'https://media.chase.com/news/chase-doordash-benefits', 'https://creditcards.chase.com/cash-back-credit-cards/freedom/unlimited'],
      },
    ],
    perks: [
      coverPerk(L('Purchase protection: 120 days (90 in NY), $500/item, $50,000/account. Extended U.S. warranty: +1 year on eligible warranties of up to 3 years, 4 years total; $10,000/item, $50,000/account. Pay at least part with this card or rewards; exclusions apply.', '购物保障：120 天（纽约 90 天），每件 $500、每账户 $50,000。合格美国保修不超过 3 年时延长 1 年，合计不超过 4 年；每件 $10,000、每账户 $50,000。须用本卡或积分支付至少部分金额，适用除外条款。', '購物保障：120 天（紐約 90 天），每件 $500、每帳戶 $50,000。合格美國保固不超過 3 年時延長 1 年，合計不超過 4 年；每件 $10,000、每帳戶 $50,000。須用本卡或點數支付至少部分金額，適用除外條款。')),
      coverPerk(L('Trip cancellation/interruption: covered nonrefundable passenger fares, up to $1,500/traveler and $6,000/trip. Rental theft/collision: up to $60,000 for rentals up to 31 days; secondary in the U.S., primary abroad. Pay the full rental with this card/rewards and decline CDW; exclusions apply.', '行程取消/中断：合格不可退客运费用，每人最高 $1,500、每行程 $6,000。租车盗损险最高 $60,000，租期不超过 31 天；美国境内 secondary、境外 primary。租车须全额用本卡/积分支付并拒绝 CDW，适用除外条款。', '行程取消/中斷：合格不可退客運費用，每人最高 $1,500、每行程 $6,000。租車失竊與碰撞保障最高 $60,000，租期不超過 31 天；美國境內 secondary、境外 primary。租車須全額用本卡/點數支付並拒絕 CDW，適用除外條款。')),
      L('Travel and emergency assistance: referrals; service costs are yours.', '旅行和紧急援助提供转介，实际服务费用自付。', '旅遊和緊急援助提供轉介，實際服務費用自付。'),
      L('Roadside assistance: pay per use in the U.S. and Canada; no enrollment.', '美国及加拿大道路援助，按次收费，无须登记。', '美國及加拿大道路救援，按次收費，無須登錄。'),
      coverPerk(L('Zero liability for unauthorized charges; report promptly. Authorized-user misuse is excluded.', '未经授权交易零责任，须及时报告；不含附卡人擅自用卡。', '未經授權交易零責任，須及時通報；不含附卡人擅自用卡。')),
      statusPerk(L('DashPass: first activation Feb 1, 2025–Dec 31, 2029 gives 6 free months per account; then auto-renews at the current monthly price unless canceled. U.S. address, eligible orders and direct card payment required.', 'DashPass：2025-02-01 至 2029-12-31 首次激活，每账户免费 6 个月；之后按当时月费自动续订，除非取消。须有美国地址、合格订单并直接用本卡付款。', 'DashPass：2025-02-01 至 2029-12-31 首次啟用，每帳戶免費 6 個月；之後依當時月費自動續訂，除非取消。須有美國地址、合格訂單並直接用本卡付款。')),
      L('Cash, gift cards and Chase Travel: 1¢/point; cash has no minimum. Amazon/PayPal checkout: 0.8¢/point. Combine only with your own or one household member’s eligible UR card; account restrictions apply.', '现金、礼品卡及 Chase Travel 每点 1 美分，现金兑换无最低门槛；Amazon/PayPal 结账每点 0.8 美分。只可合并到本人或一位同住家人的合格 UR 卡，受账户状态限制。', '現金、禮物卡及 Chase Travel 每點 1 美分，現金兌換無最低門檻；Amazon/PayPal 結帳每點 0.8 美分。只可合併到本人或一位同住家人的合格 UR 卡，受帳戶狀態限制。'),
      L('Chase Offers: targeted merchant discounts require activation and payment with the same card; individual terms apply.', 'Chase Offers 商户定向优惠须先激活，再用同一张卡付款，条件按各项条款。', 'Chase Offers 商家專屬優惠須先啟用，再用同一張卡片付款，條件依各項條款。'),
    ],
    timed: [
      { text: L('Through Sep 30, 2027: 2% total on eligible Lyft app rides, bikes/scooters and memberships; excludes gift cards, rentals and fees.', '至 2027-09-30，Lyft App 合格乘车、自行车/滑板车及会员消费合计返现 2%；不含礼品卡、租车及费用。', '至 2027-09-30，Lyft App 合格乘車、自行車/滑板車及會員消費合計現金回饋 2%；不含禮物卡、租車及費用。'), until: '2027-09-30' },
    ],
    tips: [
      POOL,
      L('A common landing spot when you downgrade a Sapphire card: 1.5x on everything.', 'Sapphire 降级时常降成这张：所有消费 1.5x。', 'Sapphire 降級時常降成這張：所有消費 1.5x。'),
      FTF3,
    ],
    changes: [{ date: '2026-12-10', what: L('Catalog review: added omitted DoorDash discounts, DashPass, Lyft and protection/redemption details; annual fee and base earning rates unchanged. This is the review date, not a policy effective date.', '资料核对：补原先漏列的 DoorDash 优惠、DashPass、Lyft 及保障/兑换细节；年费及基础攒点不变。此为核对日期，不是政策生效日。', '資料核對：補原先漏列的 DoorDash 優惠、DashPass、Lyft 及保障/兌換細節；年費及基本累積點數不變。此為核對日期，不是政策生效日。') }],
    sources: ['https://creditcards.chase.com/cash-back-credit-cards/freedom/unlimited', 'https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0509_Web.pdf', 'https://static.chasecdn.com/content/services/structured-document/document.en.pdf/card/benefits-center/product-benefits-guide-pdf/BGC11366_v2.pdf', 'https://www.chase.com/digital/resources/terms-of-use/freedom-doordash.html', 'https://media.chase.com/news/chase-doordash-benefits', 'https://www.lyft.com/Chase'],
    asOf: '2026-12',
  },
  {
    id: 'chase-freedom-flex',
    issuer: 'chase',
    name: 'Chase Freedom Flex',
    short: 'Freedom Flex',
    aliases: ['CFF'],
    network: 'mastercard',
    kind: 'personal',
    fee: 0,
    program: 'ur',
    face: ['#26457a', '#101f3d'],
    // 每季度轮换的 5x 类别写成 pick（cats 是空的）：这一季是哪几类、激活了没有由用户在卡片页填，只在那一季算（core/earn.js）；
    // 写死在 cats 里的话「用哪张卡」会一直把它排在前面
    earn: [
      { key: 'rotating', rate: 5, cats: [], pick: { kind: 'rotating', per: 'quarter', activate: true }, limit: { usd: 1500, per: 'quarter' },
        note: L('Categories that rotate every quarter (see the Chase calendar); activate each quarter', '每季度轮换的类别（看 Chase 公布的日历），每个季度都要激活', '每季輪換的類別（看 Chase 公布的行事曆），每一季都要啟用'),
        cap: L('First $1,500 in combined purchases each quarter, then 1x', '每季度合计前 $1,500，超过的 1x', '每季合計前 $1,500，超過的 1x') },
      { rate: 5, cats: ['portal'], portal: true, note: CHASE_TRAVEL },
      { rate: 3, cats: ['dining'], note: DINING },
      { rate: 3, cats: ['drugstores'], note: DRUGSTORES },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      coverPerk(L('Cell phone protection when you pay your monthly phone bill with this card', '用这张卡付手机月费就有手机保险', '用這張卡付手機月費就有手機保險')),
      coverPerk(PROTECT),
      coverPerk(FREEDOM_INS),
    ],
    tips: [
      L('5x on up to $1,500 in combined purchases each quarter in categories that rotate every quarter; activate each quarter in the Chase app or website.',
        '每季度轮换的 5x 类别：每季度合计 $1,500 以内，每个季度都要在 Chase App 或网站上激活（类别看 Chase 公布的日历）。',
        '每季輪換的 5x 類別：每季合計 $1,500 以內，每一季都要在 Chase App 或網站上啟用（類別看 Chase 公布的行事曆）。'),
      POOL,
      FTF3,
    ],
    sources: ['https://creditcards.chase.com/cash-back-credit-cards/freedom/flex'],
    asOf: '2026-06',
  },
  {
    id: 'chase-ink-preferred',
    issuer: 'chase',
    name: 'Ink Business Preferred Credit Card',
    short: 'Ink Preferred',
    aliases: ['CIP'],
    network: 'visa',
    kind: 'business',
    fee: 95,
    program: 'ur',
    face: ['#37465f', '#161d2b'],
    earn: [
      {
        rate: 3, cats: ['travel', 'transit', 'phone'],
        note: L('Travel; internet, cable and phone; also shipping, and advertising on social media and search engines', '旅行；网费、有线电视、电话费；还有运费、社交媒体和搜索引擎上的广告', '旅遊；網路、有線電視、電信費；還有運費、社群媒體和搜尋引擎上的廣告'),
        key: 'biz3', limit: { usd: 150000, per: 'cardYear' }, cap: L('First $150,000 combined each card year, then 1x', '每个卡年合计前 $150,000，超过的 1x', '每個卡片年度合計前 $150,000，超過的 1x'),
      },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      coverPerk(L('Cell phone protection up to $1,000 per claim, for you and employees on the phone bill paid with this card', '用这张卡付手机账单：本人和账单上的员工都有手机保险，每次最多 $1,000', '用這張卡付手機帳單：本人和帳單上的員工都有手機保險，每次最多 $1,000')),
      coverPerk(BIZ_CDW),
      coverPerk(L('Trip cancellation / interruption insurance', '行程取消 / 中断保险', '行程取消 / 中斷保險')),
      coverPerk(PROTECT),
      NO_FTF,
    ],
    tips: [
      L('Holding this card lets you combine Ink Cash, Ink Unlimited and Freedom points here and transfer them to airline and hotel partners.', '有了这张卡，Ink Cash、Ink Unlimited、Freedom 的点数合并过来就能转到航空、酒店伙伴。', '有了這張卡，Ink Cash、Ink Unlimited、Freedom 的點數合併過來就能轉到航空、飯店夥伴。'),
      BIZ_524,
    ],
    sources: ['https://creditcards.chase.com/business-credit-cards/ink/business-preferred'],
    asOf: '2026-06',
  },
  {
    id: 'chase-ink-cash',
    issuer: 'chase',
    name: 'Ink Business Cash Credit Card',
    bank: 'JPMorgan Chase Bank, N.A.',
    short: 'Ink Cash',
    aliases: ['CIC'],
    network: 'visa',
    kind: 'business',
    fee: 0,
    program: 'ur',
    face: ['#3b97bd', '#1a5f82'],
    earn: [
      { key: 'essentials', rate: 5, cats: ['office', 'phone'], note: L('Office supply stores; internet, cable and phone services', '办公用品店；网费、有线电视、电话费', '辦公用品店；網路、有線電視、電信費'), cap: L('First $25,000 combined per account anniversary year, then 1x; first ends with the statement after the anniversary, then every 12 billing cycles.', '每个账户周年年度合计前 $25,000，之后 1x；首期至周年后的首张账单，此后每 12 个账单周期。', '每個帳戶週年年度合計前 $25,000，之後 1x；首期至週年後的首張帳單，此後每 12 個帳單週期。'), limit: { usd: 25000, per: 'statementYear' }, src: ['https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0475_Web.pdf'] },
      { key: 'gasDining', rate: 2, cats: ['gas', 'dining'], note: L('Gas stations and restaurants, including takeout and eligible delivery', '加油站和餐厅，含外带及合格外送', '加油站和餐廳，含外帶及合格外送'), cap: L('Separate $25,000 combined per account anniversary year, then 1x; first ends with the statement after the anniversary, then every 12 billing cycles.', '另有每个账户周年年度合计前 $25,000，之后 1x；首期至周年后的首张账单，此后每 12 个账单周期。', '另有每個帳戶週年年度合計前 $25,000，之後 1x；首期至週年後的首張帳單，此後每 12 個帳單週期。'), limit: { usd: 25000, per: 'statementYear' }, src: ['https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0475_Web.pdf'] },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [
      {
        key: 'instacart', name: L('Instacart credit', 'Instacart 额度', 'Instacart 額度'), value: 20, period: 'month',
        from: '2025-05-01', until: '2027-12-31', who: 'promo', enroll: true,
        cond: L('Activate the complimentary card-linked Instacart+ membership and keep membership active; pay with the enrolling card. One offer per household; U.S. address required.', '先激活本卡免费 Instacart+ 并保持会员有效，用登记的卡付款；每户一份，须有美国地址。', '先啟用本卡免費 Instacart+ 並保持會員有效，用登錄的卡片付款；每戶一份，須有美國地址。'),
        note: L('Calendar-month credit on one retailer’s eligible Instacart.com purchases; no rollover. Excludes taxes, fees and tips; alcohol restrictions may apply.', '自然月额度，用于 Instacart.com 单一商户的合格商品；不结转。不含税、费用及小费，酒类可能受限。', '曆月額度，用於 Instacart.com 單一商家的合格商品；不遞延。不含稅、費用及小費，酒類可能受限。'),
        src: ['https://creditcards.chase.com/business-credit-cards/ink/cash', 'https://www.instacart.com/p/chase-ink'],
      },
    ],
    perks: [
      coverPerk(L('Purchase protection: 120 days (90 in NY), $10,000/item, $50,000/account. Extended U.S. warranty: +1 year on eligible warranties up to 3 years, 4 years total; $10,000/item, $50,000/calendar year. Card/rewards payment required; exclusions apply.', '购物保障：120 天（纽约 90 天），每件 $10,000、每账户 $50,000。合格美国保修不超过 3 年时延长 1 年，合计不超过 4 年；每件 $10,000、每自然年 $50,000。须用本卡/积分付款，适用除外条款。', '購物保障：120 天（紐約 90 天），每件 $10,000、每帳戶 $50,000。合格美國保固不超過 3 年時延長 1 年，合計不超過 4 年；每件 $10,000、每曆年 $50,000。須用本卡/點數付款，適用除外條款。')),
      coverPerk(L('Rental theft/collision: up to $60,000, rentals up to 31 days. Primary for U.S. business rentals and abroad; U.S. personal rentals generally secondary. Pay the full rental with this card/rewards and decline CDW; exclusions apply.', '租车盗损险最高 $60,000，租期不超过 31 天；美国因公及境外租车 primary，美国私人用途通常 secondary。须全额用本卡/积分支付并拒绝 CDW，适用除外条款。', '租車失竊與碰撞保障最高 $60,000，租期不超過 31 天；美國因公及境外租車 primary，美國私人用途通常 secondary。須全額用本卡/點數支付並拒絕 CDW，適用除外條款。')),
      L('Travel and emergency assistance provides referrals; service costs are yours.', '旅行和紧急援助提供转介，实际服务费用自付。', '旅遊和緊急援助提供轉介，實際服務費用自付。'),
      L('Roadside assistance is charged per dispatch; service costs are yours.', '道路援助按次收费，服务费用自付。', '道路救援按次收費，服務費用自付。'),
      coverPerk(L('Baggage delay over 6 hours: essentials up to $100/day, 3 days. Pay some common-carrier fare with this card/rewards; report to carrier. Exclusions apply.', '行李延误超过 6 小时：必需品每天最高 $100、最多 3 天。须用本卡/积分支付部分公共承运人票价，并向承运人报告，适用除外条款。', '行李延誤超過 6 小時：必需品每天最高 $100、最多 3 天。須用本卡/點數支付部分公共運輸業者票價，並向業者通報，適用除外條款。')),
      coverPerk(L('Lost luggage: up to $3,000/traveler/trip; NY and valuables sublimits apply. Pay some common-carrier fare with this card/rewards; carrier reimbursement is deducted.', '行李遗失：每人每行程最高 $3,000，纽约及贵重物品另有限额。须用本卡/积分支付部分公共承运人票价，扣除承运人赔款。', '行李遺失：每人每行程最高 $3,000，紐約及貴重物品另有限額。須用本卡/點數支付部分公共運輸業者票價，扣除業者理賠。')),
      coverPerk(L('Travel accident: up to $500,000 common-carrier / $100,000 24-hour coverage; covered loss and trip conditions apply. Pay some common-carrier fare with this card/rewards; benefits do not stack.', '旅行意外：公共承运人最高 $500,000、24 小时保障最高 $100,000，须符合损失及旅程条件；用本卡/积分支付部分票价，两种保障不叠加。', '旅遊意外：公共運輸業者最高 $500,000、24 小時保障最高 $100,000，須符合損失及旅程條件；用本卡/點數支付部分票價，兩種保障不疊加。')),
      statusPerk(L('Instacart+: activate May 1, 2025–Dec 31, 2027 for 3 free months per account; then auto-renews at $99/year or the current annual price unless canceled. Existing paid/trial memberships have separate timing rules.', 'Instacart+：2025-05-01 至 2027-12-31 激活，每账户免费 3 个月；之后按每年 $99 或当时年费自动续订，除非取消。已有付费/试用会员另有衔接规则。', 'Instacart+：2025-05-01 至 2027-12-31 啟用，每帳戶免費 3 個月；之後依每年 $99 或當時年費自動續訂，除非取消。已有付費/試用會員另有銜接規則。')),
      L('Employee cards at no additional cost; set individual spending limits.', '员工卡无额外费用，可设个人消费上限。', '員工卡無額外費用，可設個人消費上限。'),
      coverPerk(L('Zero liability for unauthorized charges; report promptly. Authorized-user misuse is excluded.', '未经授权交易零责任，须及时报告；不含附卡人擅自用卡。', '未經授權交易零責任，須及時通報；不含附卡人擅自用卡。')),
      L('Cash, gift cards and Chase Travel: 1¢/point; Amazon checkout: 0.8¢. Points must benefit the business. Combining is restricted to eligible accounts of you, one household member or the company owner, as applicable.', '现金、礼品卡及 Chase Travel 每点 1 美分，Amazon 结账每点 0.8 美分；积分须用于公司利益。只可按适用条件合并至本人、一位同住家人或公司所有人的合格账户。', '現金、禮物卡及 Chase Travel 每點 1 美分，Amazon 結帳每點 0.8 美分；點數須用於公司利益。只可依適用條件合併至本人、一位同住家人或公司所有人的合格帳戶。'),
    ],
    timed: [
      { text: L('Through Sep 30, 2027: 5% total on eligible Lyft app rides, bikes/scooters and memberships; excludes gift cards, rentals and fees.', '至 2027-09-30，Lyft App 合格乘车、自行车/滑板车及会员消费合计返现 5%；不含礼品卡、租车及费用。', '至 2027-09-30，Lyft App 合格乘車、自行車/滑板車及會員消費合計現金回饋 5%；不含禮物卡、租車及費用。'), until: '2027-09-30' },
    ],
    tips: [
      L('Gift cards bought at office supply stores (Staples, Office Depot) earn 5x too, a common way to use up the $25,000.', '在办公用品店（Staples、Office Depot）买的礼品卡也算 5x，很多人这样用满 $25,000。', '在辦公用品店（Staples、Office Depot）買的禮物卡也算 5x，很多人這樣用滿 $25,000。'),
      POOL,
      BIZ_524,
      FTF3,
    ],
    changes: [{ date: '2026-12-10', what: L('Catalog review: clarified the two separate $25,000 billing-year caps and added omitted Instacart, Lyft, protection and redemption details. Annual fee and base rates unchanged; historical effective dates remain incomplete.', '资料核对：明确两组各 $25,000 的账单年度上限，补原先漏列的 Instacart、Lyft、保障及兑换细节。年费、基础倍数不变，历史生效日仍有缺口。', '資料核對：明確兩組各 $25,000 的帳單年度上限，補原先漏列的 Instacart、Lyft、保障及兌換細節。年費、基本倍數不變，歷史生效日仍有缺口。') }],
    sources: ['https://creditcards.chase.com/business-credit-cards/ink/cash', 'https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0475_Web.pdf', 'https://www.chasebenefits.com/K113-016/pdf/BGC11375_v2.pdf', 'https://creditcards.chase.com/ink-business-credit-cards/customers?CELL=6H8X', 'https://www.instacart.com/p/chase-ink'],
    asOf: '2026-12',
  },
  {
    id: 'chase-ink-unlimited',
    issuer: 'chase',
    bank: 'JPMorgan Chase Bank, N.A.',
    name: 'Ink Business Unlimited Credit Card',
    short: 'Ink Unlimited',
    aliases: ['CIU'],
    network: 'visa',
    kind: 'business',
    fee: 0,
    program: 'ur',
    face: ['#8d99a6', '#4e5967'],
    earn: [
      { rate: 1.5, cats: ['other'], note: L('Every purchase', '所有消费', '所有消費') },
    ],
    benefits: [
      { key: 'instacart', name: L('Instacart monthly credit', 'Instacart 每月额度', 'Instacart 每月額度'), value: 20, period: 'month', from: '2025-05-01', until: '2027-12-31', who: 'all', enroll: true, cond: L('Activate at instacart.com/p/chase-ink; active Instacart+ required. Pay with this card at one retailer; no rollover. Excludes taxes, fees and tips; one offer per household. Product changes forfeit the offer.', '在 instacart.com/p/chase-ink 激活并保持 Instacart+ 会员；用本卡向一家零售商购物，不结转。税费、小费不计，每户限一份，换卡产品失去优惠。', '在 instacart.com/p/chase-ink 啟用並維持 Instacart+ 會員；用本卡向一家零售商購物，不遞延。稅費、小費不計，每戶限一份，轉換卡片產品即失去優惠。'), src: ['https://creditcards.chase.com/business-credit-cards/ink/unlimited'] },
    ],
    perks: [
      coverPerk(PROTECT),
      coverPerk(BIZ_CDW),
      L('5% total cash back on qualifying Lyft app purchases, Apr 1, 2025 through Sep 30, 2027; includes rides, bikes, scooters and memberships, excludes gift cards, car rentals and miscellaneous fees.', '2025-04-01 至 2027-09-30，在 Lyft App 用本卡支付符合条件的消费共返 5%；含乘车、自行车、滑板车和会员，不含礼品卡、租车和杂费。', '2025-04-01 至 2027-09-30，在 Lyft App 用本卡支付符合資格的消費共回饋 5%；含乘車、自行車、滑板車和會員，不含禮品卡、租車和雜費。'),
      statusPerk(L('Activate 3 complimentary months of Instacart+ by Dec 31, 2027 (offer starts May 1, 2025); U.S. address required, no digital-wallet enrollment. It then auto-renews at $99/year or the current rate unless canceled; existing paid memberships pause during the benefit.', '2025-05-01 至 2027-12-31 可激活 3 个月免费 Instacart+，须美国地址，不通过数字钱包登记；之后按 $99/年或届时价格自动续费，需主动取消。已有付费会员在免费期暂停。', '2025-05-01 至 2027-12-31 可啟用 3 個月免費 Instacart+，須美國地址，不透過數位錢包登錄；之後按 $99/年或當時價格自動續費，須主動取消。既有付費會員在免費期間暫停。')),
      coverPerk(L('Baggage delay insurance and lost luggage reimbursement; coverage conditions and exclusions in the Guide to Benefits apply.', '行李延误保险和行李遗失赔偿，须符合福利指南的承保条件及除外条款。', '行李延誤保險和行李遺失理賠，須符合權益指南的承保條件及除外條款。')),
      coverPerk(L('Travel accident insurance; travel and emergency referrals and roadside dispatch (services are at your expense).', '旅行意外保险；旅行紧急转介及道路救援调度，服务费用自付。', '旅行意外保險；旅行緊急轉介及道路救援調度，服務費用自付。')),
    ],
    tips: [POOL, BIZ_524, FTF3],
    sources: ['https://creditcards.chase.com/business-credit-cards/ink/unlimited', 'https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0516_Web.pdf', 'https://creditcards.chase.com/ink-business-credit-cards/customers', 'https://static.chasecdn.com/content/services/structured-document/document.en.pdf/card/benefits-center/product-benefits-guide-pdf/BGC11375_v2.pdf', 'https://www.lyft.com/blog/posts/lyft-deepens-its-partnership-with-chase', 'https://sites.chase.com/services/creatives/pricingandterms.html/content/dam/pricingandterms/LGC63749.html'],
    changes: [{ date: '2025-05-01', what: L('Instacart+ activation offers 3 complimentary months and a $20 monthly credit while membership is active, through Dec 31, 2027.', '激活 Instacart+ 可获 3 个月免费会员，有效会员每月 $20 额度，至 2027-12-31。', '啟用 Instacart+ 可獲 3 個月免費會員，有效會員每月 $20 額度，至 2027-12-31。') }],
    asOf: '2026-12',
  },
  // United 2024 年改版加的几项额度（United Hotels、打车、Instacart……）拿不准额度和重置方式，先放 tips；asOf 写早一点
  {
    id: 'chase-united-explorer',
    issuer: 'chase',
    name: 'United Explorer Card',
    short: 'United Explorer',
    nick: L('United Explorer', '美联航 Explorer', '聯合航空 Explorer'),
    formerly: ['United MileagePlus Explorer Card'],
    network: 'visa',
    kind: 'personal',
    fee: 150,
    program: 'united',
    face: ['#2f62b8', '#122f6b'],
    earn: [
      { rate: 3, cats: ['united'], note: UA_ONLY },
      { rate: 2, cats: ['dining'], note: DINING },
      { rate: 2, cats: ['hotels'], note: L('Hotel stays booked directly with the hotel', '直接向酒店订的住宿', '直接向飯店訂的住宿') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [
      {
        key: 'clubPass', name: L('United Club one-time passes', 'United Club 单次通行证', 'United Club 單次通行證'), count: 2, voucher: true, period: 'cardYear', holder: 'account',
        note: L('Two passes are deposited into the primary cardmember’s MileagePlus account after opening and every 12 months thereafter; allow 4 weeks. Eligible authorized users may use the same passes. Record each pass with its printed expiration date.',
          '开户后及此后每 12 个月，两张通行证记入主卡人的 MileagePlus 账户，可能需 4 周。符合条件的 AU 可使用同一批通行证；每张按券面有效期记录。',
          '開戶後及此後每 12 個月，兩張通行證記入正卡持卡人的 MileagePlus 帳戶，可能需 4 週。符合資格的附卡可使用同一批通行證；每張依券面有效期記錄。'),
        src: ['https://creditcards.chase.com/travel-credit-cards/united/united-explorer'],
      },
      ge(120),
    ],
    perks: [
      L('First checked bag free for you and one companion on the same reservation (buy the ticket with this card)', '本人和同一订单的一位同伴第一件托运行李免费（要用这张卡买机票）', '本人和同一訂單的一位同行者第一件託運行李免費（要用這張卡買機票）'),
      UA_BOARDING,
      UA_INFLIGHT,
      UA_AWARD,
      NO_FTF,
    ],
    tips: [
      L("The 2024 refresh added credits such as United Hotels, rideshare and Instacart; their amounts, reset timing and enrollment are to be confirmed.",
        "2024 年改版后还加了几项额度（比如 United Hotels、打车、Instacart）：额度、多久重置、要不要登记待确认。",
        "2024 年改版後還加了幾項額度（比如 United Hotels、叫車、Instacart）：額度、多久重置、要不要登錄待確認。"),
      L('The annual fee is often waived the first year.', '第一年常常免年费。', '第一年常常免年費。'),
    ],
    sources: ['https://creditcards.chase.com/travel-credit-cards/united/united-explorer'],
    asOf: '2026-12',
  },
  {
    id: 'chase-united-quest',
    issuer: 'chase',
    name: 'United Quest Card',
    short: 'United Quest',
    nick: L('United Quest', '美联航 Quest', '聯合航空 Quest'),
    network: 'visa',
    kind: 'personal',
    fee: 350,
    program: 'united',
    face: ['#21385b', '#0b1729'],
    earn: [
      { rate: 4, cats: ['united'], note: UA_ONLY },
      { rate: 2, cats: ['travel', 'transit'], note: L('All other travel: other airlines, hotels, car rentals, transit, rideshare', '其他旅行：别的航空公司、酒店、租车、公共交通、打车', '其他旅遊：其他航空公司、飯店、租車、大眾運輸、叫車') },
      { rate: 2, cats: ['dining'], note: DINING },
      { rate: 2, cats: ['streaming'], note: STREAMING },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [ge(120)],
    perks: [
      L('First and second checked bags free for you and one companion on the same reservation (buy the ticket with this card)', '本人和同一订单的一位同伴前两件托运行李免费（要用这张卡买机票）', '本人和同一訂單的一位同行者前兩件託運行李免費（要用這張卡買機票）'),
      UA_BOARDING,
      UA_INFLIGHT,
      UA_AWARD,
      NO_FTF,
    ],
    tips: [
      L("Each card year comes with a United travel credit (a $125 United purchase credit before the 2024 refresh), plus award flight discounts and partner credits (United Hotels, rideshare, Instacart…); amounts and reset timing are to be confirmed.",
        "每个卡年有一笔 United 的旅行额度（2024 年改版前是 $125 的 United 消费额度），还有里程票折扣和合作额度（United Hotels、打车、Instacart……）：额度和多久重置待确认。",
        "每個卡片年度有一筆 United 的旅遊額度（2024 年改版前是 $125 的 United 消費額度），還有哩程票折扣和合作額度（United Hotels、叫車、Instacart……）：額度和多久重置待確認。"),
    ],
    sources: ['https://creditcards.chase.com/travel-credit-cards/united/united-quest'],
    asOf: '2026-12',
  },
  // Southwest 2025 年改版（年费、登机和选座的福利）和 2026 年 1 月改成对号入座以后的情况拿不准：benefits 先空着，tips 里写清楚要核对，asOf 写早一点
  {
    id: 'chase-southwest-plus',
    issuer: 'chase',
    name: 'Southwest Rapid Rewards Plus Credit Card',
    short: 'Southwest Plus',
    nick: L('Southwest Plus', '西南航空 Plus', '西南航空 Plus'),
    network: 'visa',
    kind: 'personal',
    fee: 99,
    program: 'southwest',
    face: ['#5b7fd6', '#2c4aa6'],
    earn: [
      { rate: 2, cats: ['southwest'], note: SW_ONLY },
      { key: 'gasGroceries', rate: 2, cats: ['gas', 'groceries'], limit: { usd: 5000, per: 'statementYear' }, cap: L('First $5,000 combined per account anniversary year, then 1X.', '每个账户周年年度合计前 $5,000，之后 1 倍。', '每個帳戶週年年度合計前 $5,000，之後 1 倍。') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      L('3,000 bonus points each card anniversary', '每个开卡周年日送 3,000 积分', '每個開卡週年日送 3,000 點'),
      SW_BAG,
      statusPerk(SW_CP),
      SW_INFLIGHT,
      L('Available Standard seats within 48 hours of departure and Group 5 boarding for the primary cardmember and up to eight passengers on the same reservation; AU cards do not independently qualify. One 10% flight discount code each anniversary year, excluding Basic fares.', '起飞前 48 小时内可选有空位的 Standard 座位，并享第 5 组登机；限主卡及同预订最多八位同行者，AU 不单独享有。每个周年年度有一份机票九折码，Basic 票价不适用。', '起飛前 48 小時內可選有空位的 Standard 座位，並享第 5 組登機；限正卡及同筆訂位最多八位同行者，附卡不單獨享有。每個週年年度有一份機票九折碼，Basic 票價不適用。'),
      NO_FTF,
    ],
    tips: [SW_CP_TIP],
    sources: ['https://creditcards.chase.com/travel-credit-cards/southwest/plus'],
    asOf: '2026-12',
  },
  {
    id: 'chase-southwest-priority',
    issuer: 'chase',
    name: 'Southwest Rapid Rewards Priority Credit Card',
    short: 'Southwest Priority',
    nick: L('Southwest Priority', '西南航空 Priority', '西南航空 Priority'),
    network: 'visa',
    kind: 'personal',
    fee: 229,
    program: 'southwest',
    face: ['#2e3f93', '#151f58'],
    earn: [
      { rate: 4, cats: ['southwest'], note: SW_ONLY },
      { rate: 2, cats: ['gas', 'dining'] },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      L('7,500 bonus points each card anniversary', '每个开卡周年日送 7,500 积分', '每個開卡週年日送 7,500 點'),
      SW_BAG,
      statusPerk(SW_CP),
      SW_INFLIGHT,
      L('Preferred seats at booking and available Extra Legroom upgrades within 48 hours of departure; Group 5 boarding. Primary cardmember plus up to eight passengers on the same reservation; AU cards do not independently qualify.', '订票时可选 Preferred 座位，起飞前 48 小时内可升有空位的 Extra Legroom；第 5 组登机。限主卡及同预订最多八位同行者，AU 不单独享有。', '訂票時可選 Preferred 座位，起飛前 48 小時內可升有空位的 Extra Legroom；第 5 組登機。限正卡及同筆訂位最多八位同行者，附卡不單獨享有。'),
      NO_FTF,
      statusPerk(L('Card spending also earns tier qualifying points toward A-List status', '刷卡消费也算 A-List 会籍的资格积分', '刷卡消費也算 A-List 會籍的資格點數')),
    ],
    tips: [SW_CP_TIP],
    sources: ['https://creditcards.chase.com/travel-credit-cards/southwest/priority'],
    asOf: '2026-12',
  },
  {
    id: 'chase-hyatt',
    issuer: 'chase',
    name: 'World of Hyatt Credit Card',
    short: 'World of Hyatt',
    nick: L('Hyatt card', '凯悦卡', '凱悅卡'),
    network: 'visa',
    kind: 'personal',
    fee: 95,
    program: 'hyatt',
    face: ['#3d6296', '#1c355c'],
    earn: [
      { rate: 4, cats: ['hyatt'], note: L('Hyatt hotels and resorts (on top of the points you earn as a member)', '凯悦旗下的酒店和度假村（另外还有会员本身的积分）', '凱悅旗下的飯店和度假村（另外還有會員本身的點數）') },
      { rate: 2, cats: ['dining'], note: L('Restaurants', '餐厅', '餐廳') },
      { rate: 2, cats: ['flights'], note: L('Airline tickets bought directly from the airline', '直接向航空公司买的机票', '直接向航空公司買的機票') },
      { rate: 2, cats: ['transit'], note: L('Local transit and commuting: transit, taxis, rideshare, tolls', '市内交通和通勤：公共交通、出租车、打车、过路费', '市內交通和通勤：大眾運輸、計程車、叫車、通行費') },
      { rate: 2, cats: ['gym'], note: L('Gym and fitness club memberships', '健身房会员费', '健身房會員費') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [
      {
        key: 'fnr', name: L('Category 1–4 free night', '1–4 类酒店免费房晚', '第 1–4 類飯店免費住宿券'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true, worth: 200,
        note: L('One free night at a Category 1–4 Hyatt hotel after each card anniversary.', '每个开卡周年日后给一张免费房晚，凯悦 1–4 类的酒店能用。', '每個開卡週年日後給一張免費住宿券，凱悅第 1–4 類的飯店能用。'),
      },
    ],
    perks: [
      statusPerk(L('World of Hyatt Discoverist status', '凯悦 Discoverist 会籍', '凱悅 Discoverist 會籍')),
      statusPerk(L('5 tier-qualifying night credits each year, plus 2 more for every $5,000 spent', '每年送 5 个定级房晚，每消费 $5,000 再给 2 个', '每年送 5 個資格晚數，每消費 $5,000 再給 2 個')),
      L('Another Category 1–4 free night after $15,000 in purchases in a calendar year', '一个自然年消费满 $15,000 再给一张 1–4 类免费房晚', '一個日曆年消費滿 $15,000 再給一張第 1–4 類免費住宿券'),
      NO_FTF,
    ],
    tips: [
      L('Hyatt points are among the most valuable hotel points; Chase Ultimate Rewards transfer to Hyatt 1:1.', '凯悦积分是最值钱的酒店积分之一；Chase 的 UR 可以 1:1 转过来。', '凱悅點數是最值錢的飯店點數之一；Chase 的 UR 可以 1:1 轉過來。'),
      L('Use the free night where a Category 1–4 room is most expensive in cash.', '免费房晚用在现金价最贵的 1–4 类酒店最划算。', '免費住宿券用在現金價最貴的第 1–4 類飯店最划算。'),
    ],
    sources: ['https://creditcards.chase.com/travel-credit-cards/world-of-hyatt-credit-card'],
    asOf: '2026-06',
  },
  {
    id: 'chase-ihg-premier',
    issuer: 'chase',
    name: 'IHG One Rewards Premier Credit Card',
    short: 'IHG Premier',
    nick: L('IHG Premier', '洲际 Premier', '洲際 Premier'),
    formerly: ['IHG Rewards Club Premier Credit Card'],
    network: 'mastercard',
    kind: 'personal',
    // 新版 $150 只确定了新申请的；已有账户 2027 年按通知调整、哪天还没确认，照规矩留原来的 $99（确认了以后改成 150、fees 写 { fee: 99, until: 那天 }）
    fee: 99,
    changes: [{ date: '2026-10-01', what: L('New applications pay a $150 annual fee (was $99). Existing accounts change in 2027 according to the issuer notice; the catalog keeps $99 until that date is confirmed.', '新申请年费为 $150（原 $99）；已有账户于 2027 年按银行通知调整，日期确认前资料库仍按 $99 计。', '新申請年費為 $150（原 $99）；既有帳戶於 2027 年依銀行通知調整，日期確認前資料庫仍以 $99 計。') }],
    program: 'ihg',
    face: ['#45464c', '#1d1e22'],
    earn: [
      { rate: 10, cats: ['ihg'], note: L('IHG Hotels & Resorts (up to 24x with member and Gold Elite points)', 'IHG 旗下的酒店（加上会员和金卡会籍的积分，最多一共 24x）', 'IHG 旗下的飯店（加上會員和金卡會籍的點數，最多一共 24x）') },
      { rate: 5, cats: ['gas', 'dining', 'groceries'], note: L('Gas stations, restaurants and grocery stores', '加油站、餐厅和超市', '加油站、餐廳和超市') },
      { rate: 3, cats: ['other'] },
      { rate: 5, cats: ['travel', 'transit'], until: '2026-12-31', note: L('Other travel purchases posted through December 31, 2026', '2026-12-31 前入账的其他旅行消费', '2026-12-31 前入帳的其他旅遊消費') },
      { rate: 5, cats: ['flights', 'carRental'], from: '2027-01-01', note: L('Flights bought directly from airlines and car rental agencies', '直接向航空公司买机票，以及租车公司', '直接向航空公司買機票，以及租車公司') },
    ],
    benefits: [
      {
        key: 'fnr', name: L('Anniversary free night', '周年免费房晚', '週年免費住宿券'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true, worth: 150,
        note: L('One free night after each card anniversary at hotels up to 50,000 points a night; you can top it up with your own points.',
          '每个开卡周年日后给一张免费房晚：每晚 50,000 积分以内的酒店能用，贵一点的可以自己加积分补。',
          '每個開卡週年日後給一張免費住宿券：每晚 50,000 點以內的飯店能用，貴一點的可以自己加點數補。'),
      },
      { key: 'foodBeverage', name: L('IHG Food & Beverage Reward', 'IHG 餐饮券', 'IHG 餐飲券'), count: 1, voucher: true, worth: 25, period: 'quarter', from: '2026-10-01', holder: 'primary', who: 'cohort', cond: L('New Premier terms launched October 1, 2026; existing accounts must confirm the issuer’s benefit-effective notice.', '2026-10-01 推出的新版 Premier 条款；已有账户须按银行福利生效通知确认。', '2026-10-01 推出的新版 Premier 條款；既有帳戶須依銀行權益生效通知確認。'),
        note: L('One $25 voucher each calendar quarter, expiring at quarter end. Redeem once against eligible charges on the primary cardmember’s room bill at participating hotels; unused value is forfeited. Excluded properties, third-party delivery and tax restrictions apply.', '每个自然季度一张 $25 券，季度末到期；限一次抵参与酒店中主卡本人房账上的合格餐饮，余额作废。部分酒店、第三方外送及税费不适用。', '每個曆季一張 $25 券，季末到期；限一次折抵參與飯店中正卡本人房帳上的合格餐飲，餘額作廢。部分飯店、第三方外送及稅費不適用。'), src: ['https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier'] },
      { key: 'flightCredit', name: L('Annual airline statement credit', '年度机票返还', '年度機票回饋'), value: 100, period: 'year', from: '2026-10-01', until: '2027-12-31', holder: 'account', who: 'cohort', cond: L('New Premier terms launched October 1, 2026; existing accounts must confirm the issuer’s benefit-effective notice.', '2026-10-01 推出的新版 Premier 条款；已有账户须按银行福利生效通知确认。', '2026-10-01 推出的新版 Premier 條款；既有帳戶須依銀行權益生效通知確認。'),
        note: L('One direct airline ticket purchase of at least $250 earns a $100 statement credit per calendar year through December 31, 2027. Processing date controls; allow up to 4 weeks. Refunds and closing within 90 days can reverse the credit.', '至 2027-12-31，每个自然年向航空公司直接购买机票，单笔至少 $250 返 $100；按处理日期计，最多四周入账。退款或返还后 90 天内关卡可能追回。', '至 2027-12-31，每個曆年向航空公司直接購買機票，單筆至少 $250 回饋 $100；依處理日期計，最多四週入帳。退款或回饋後 90 天內停卡可能追回。'), src: ['https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier'] },
      ge(120),
    ],
    // 2 个精英房晚那一条：条款没写累计从什么时候重新算，按用户填的累计算、不自动清零
    goals: [
      { key: 'tiers', name: L('Status from spending', '消费达标升会籍', '消費達標升會籍'), kind: 'status', period: 'year', steps: [15000, 40000],
        rewards: [L('Platinum Elite, 5 additional Elite Night Credits and 15,000 points', '白金会籍、额外 5 个精英房晚及 15,000 点', '白金會籍、額外 5 個菁英房晚及 15,000 點'), L('Diamond Elite', '钻石会籍', '鑽石會籍')],
        src: ['https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier'],
        note: L('Calendar-year spending: $15,000 earns Platinum Elite, 5 additional Elite Night Credits and 15,000 points; $40,000 earns Diamond Elite.',
          '自然年消费：满 $15,000 得白金会籍、额外 5 个精英房晚及 15,000 点；满 $40,000 得钻石会籍。',
          '曆年消費：滿 $15,000 得白金會籍、額外 5 個菁英房晚及 15,000 點；滿 $40,000 得鑽石會籍。') },
      { key: 'eliteNights', name: L('Elite Night Credits from spending', '消费换精英房晚', '消費換菁英房晚'), kind: 'eliteNight', period: 'open', every: 5000,
        reward: L('2 Elite Night Credits', '2 个精英房晚', '2 個菁英房晚'), src: ['https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier'],
        note: L('2 Elite Night Credits for every $5,000 spent. These count toward IHG status; they are not free nights.',
          '每消费 $5,000 得 2 个精英房晚。精英房晚只算 IHG 会籍资格，不是免费房晚。',
          '每消費 $5,000 得 2 個菁英房晚。菁英房晚只計入 IHG 會籍資格，不是免費住宿券。') },
    ],
    perks: [
      statusPerk(L('Automatic Gold Elite status; 15 Elite Night Credits each calendar year. Older issued free nights and account renewal notices retain their own terms.', '自动金卡会籍，每个自然年 15 个精英房晚；已签发的旧房券及账户续期通知仍按各自条款。', '自動金卡會籍，每個曆年 15 個菁英房晚；已簽發的舊住宿券及帳戶續期通知仍依各自條款。')),
      FOURTH_NIGHT,
      NO_FTF,
    ],
    tips: [
      L('New-account annual fee is $150; existing-account fees change in 2027 according to the issuer notice. Already issued free nights keep their issued point cap and expiry.', '新申请年费为 $150，已有账户于 2027 年按银行通知调整；已签发房券保留签发时的点数上限及有效期。', '新申請年費為 $150，既有帳戶於 2027 年依銀行通知調整；已簽發住宿券保留簽發時的點數上限及有效期限。'),
      L('Registered primary cardmembers receive $25 United TravelBank Cash each half-year. January–June deposits expire July 15; July–December deposits expire January 15 of the following year.', '登记后的主卡每半年获 $25 United TravelBank Cash；1–6 月入账的额度于 7 月 15 日到期，7–12 月入账的于次年 1 月 15 日到期。', '登錄後的正卡每半年獲 $25 United TravelBank Cash；1–6 月入帳的額度於 7 月 15 日到期，7–12 月入帳的於次年 1 月 15 日到期。'),
    ],
    sources: ['https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier', 'https://media.chase.com/news/ihg-premier-select-card-portfolio-updates'],
    asOf: '2026-12',
  },
  {
    id: 'chase-ihg-traveler',
    issuer: 'chase',
    bank: 'JPMorgan Chase Bank, N.A.',
    name: 'IHG One Rewards Credit Card',
    short: 'IHG Traveler',
    nick: L('IHG Traveler', '洲际 Traveler', '洲際 Traveler'),
    formerly: ['IHG Rewards Club Traveler Credit Card', 'IHG One Rewards Traveler Credit Card'],
    network: 'mastercard',
    kind: 'personal',
    fee: 0,
    program: 'ihg',
    face: ['#5f9a84', '#2f5e4c'],
    earn: [
      { rate: 5, cats: ['ihg'], note: L('IHG Hotels & Resorts', 'IHG 旗下的酒店', 'IHG 旗下的飯店') },
      { rate: 3, cats: ['dining', 'gas'], note: L('Restaurants and gas stations', '餐厅和加油站', '餐廳和加油站') },
      { rate: 2, cats: ['other'] },
      { rate: 3, cats: ['groceries'], note: L('Grocery stores, effective Oct 1, 2026', '超市，2026-10-01 起生效', '超市，2026-10-01 起生效'), src: ['https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0306_Web.pdf'] },
      { rate: 3, cats: ['utilities', 'phone', 'streaming'], until: '2026-12-31', note: L('Monthly bills posted through December 31, 2026; then 2X', '2026-12-31 前入账的每月账单，之后 2 倍', '2026-12-31 前入帳的每月帳單，之後 2 倍') },
    ],
    benefits: [
      { key: 'instacart', name: L('Instacart monthly credit', 'Instacart 每月额度', 'Instacart 每月額度'), value: 10, period: 'month', from: '2025-05-01', until: '2027-12-31', who: 'all', enroll: true, cond: L('Activate at instacart.com/p/chase-cobrands; active Instacart+ required. Pay with this card at one retailer; one order of $10 or more; no rollover. Excludes taxes, fees, tips and Uber Eats restaurant orders; one offer per household. Product changes forfeit the offer.', '在 instacart.com/p/chase-cobrands 激活并保持 Instacart+ 会员；用本卡向一家零售商购物，限一笔至少 $10 的订单；不结转。税费、小费及 Uber Eats 餐厅订单不计，每户限一份，换卡产品失去优惠。', '在 instacart.com/p/chase-cobrands 啟用並維持 Instacart+ 會員；用本卡向一家零售商購物，限一筆至少 $10 的訂單；不遞延。稅費、小費及 Uber Eats 餐廳訂單不計，每戶限一份，轉換卡片產品即失去優惠。'), src: ['https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/one-rewards', 'https://www.instacart.com/p/chase-cobrands'] },
    ],
    goals: [
      { key: 'gold', name: L('Gold Elite from spending', '消费达标升金卡', '消費達標升金卡'), kind: 'status', period: 'year', steps: [15000], from: '2027-01-01',
        rewards: [L('Gold Elite status through the following year', '金卡会籍（至下一年年底）', '金卡會籍（至下一年底）')], src: ['https://www.chase.com/personal/credit-cards/ihg/onerewards'],
        note: L('Starting 2027, $15,000 in calendar-year purchases earns Gold Elite through the following year.',
          '2027 年起每个自然年消费满 $15,000，可获金卡至下一年年底。',
          '2027 年起每個曆年消費滿 $15,000，可獲金卡至下一年底。') },
    ],
    perks: [
      L('Fourth night free on consecutive standard-room reward stays at the same hotel (not Points & Cash). From 2027, $5,000 in calendar-year purchases is required; benefit lasts through the following calendar year.', '同一家酒店连续积分兑换标准房，第 4 晚免费（不含积分加现金）。2027 年起须每个自然年消费 $5,000，达标后有效至下一自然年年底。', '同一家飯店連續點數兌換標準房，第 4 晚免費（不含點數加現金）。2027 年起須每個曆年消費 $5,000，達標後有效至下一曆年年底。'),
      L('10,000 bonus points after you spend $10,000 and make one more purchase in a card year (no automatic anniversary points or free night)', '每个卡年消费满 $10,000、再刷一笔，送 10,000 积分（没有自动给的周年积分或免费房晚）', '每個卡片年度消費滿 $10,000、再刷一筆，送 10,000 點（沒有自動給的週年點數或免費住宿券）'),
      statusPerk(L('IHG One Rewards Silver Elite status', 'IHG 银卡会籍', 'IHG 銀卡會籍')),
      statusPerk(L('5 Elite Night Credits each calendar year; existing-card first award date needs confirmation.', '每个自然年 5 个定级房晚，老持卡人首次发放时间待确认。', '每個曆年 5 晚會籍房晚，既有持卡人首次發放時間待確認。')),
      L('Save 30% on purchased IHG points paid with this card; nonrefundable and cannot combine with other point-purchase offers.', '用本卡购买 IHG 积分享七折，不退款，不与其他购分优惠叠加。', '用本卡購買 IHG 點數享七折，不退款，不與其他購點優惠併用。'),
      statusPerk(L('Activate 12 complimentary months of DashPass Feb 1, 2025 through Dec 31, 2027; U.S. address and eligible card payment required, then paid auto-renewal unless canceled.', '2025-02-01 至 2027-12-31 可激活 12 个月免费 DashPass；须美国地址和本卡付款，之后自动付费续订，需主动取消。', '2025-02-01 至 2027-12-31 可啟用 12 個月免費 DashPass；須美國地址和本卡付款，之後自動付費續訂，須主動取消。')),
      statusPerk(L('Activate 3 complimentary months of Instacart+ by Dec 31, 2027 (offer starts May 1, 2025); U.S. address required, no digital-wallet enrollment. It then auto-renews at $99/year or the current rate unless canceled; existing paid memberships pause during the benefit.', '2025-05-01 至 2027-12-31 可激活 3 个月免费 Instacart+，须美国地址，不通过数字钱包登记；之后按 $99/年或届时价格自动续费，需主动取消。已有付费会员在免费期暂停。', '2025-05-01 至 2027-12-31 可啟用 3 個月免費 Instacart+，須美國地址，不透過數位錢包登錄；之後按 $99/年或當時價格自動續費，須主動取消。既有付費會員在免費期間暫停。')),
      L('No foreign transaction fees', '无海外交易手续费', '無海外交易手續費'),
      coverPerk(L('Trip cancellation/interruption, travel accident, baggage delay and lost luggage insurance; travel emergency referrals at your expense; rental coverage is secondary in the U.S. Coverage conditions apply.', '行程取消或中断、旅行意外、行李延误和遗失保障；旅行紧急转介费用自付；美国租车险是 secondary，须符合承保条件。', '行程取消或中斷、旅行意外、行李延誤和遺失保障；旅行緊急轉介費用自付；美國租車險為 secondary，須符合承保條件。')),
      coverPerk(PROTECT),
      L('Roadside Assistance: pay per use, 24/7 in the U.S. and Canada; no membership or pre-enrollment required. Service charges and extra mileage apply.', '道路援助：美国和加拿大全天按次收费，无须会员或预先登记；服务费及额外里程费自付。', '道路援助：美國和加拿大全天按次收費，無須會員或預先登錄；服務費及額外里程費自付。'),
    ],
    tips: [
      L('No annual fee; from 2027 fourth-night-free eligibility also requires annual spending.', '免年费；2027 年起第 4 晚免费还须满足年度消费要求。', '免年費；2027 年起第 4 晚免費還須符合年度消費要求。'),
    ],
    pending: [
      { on: 'perk:1', text: L('Public terms now require $15,000 per calendar year for 10,000 points. The effective date and transition from the $10,000 card-year requirement for existing cardmembers need confirmation; Chase says account-specific dates are provided by notice.', '公开条款现为每个自然年消费 $15,000 获 10,000 积分；老持卡人从每个卡年 $10,000 条件过渡的生效日仍待确认，Chase 公告说按账户另行通知。', '公開條款現為每個曆年消費 $15,000 獲 10,000 點；既有持卡人從每個卡片年度 $10,000 條件過渡的生效日仍待確認，Chase 公告說依帳戶另行通知。') },
      { on: 'perk:3', text: L('The first annual 5 Elite Night Credits award for existing cardmembers needs confirmation; public terms specify annual posting by Feb 1 but not the first applicable year.', '老持卡人首次获每年 5 个定级房晚的年度待确认；公开条款列每年 2 月 1 日前发放，未明确首次适用年度。', '既有持卡人首次獲每年 5 晚會籍房晚的年度待確認；公開條款列每年 2 月 1 日前發放，未明確列出首次適用年度。') },
    ],
    changes: [{ date: '2026-10-01', what: L('Renamed from IHG One Rewards Traveler; grocery earns 3X, bill-category 3X ends Dec 31, 2026; fourth-night-free requires $5,000 calendar-year spend from 2027. Annual bonus transition remains unconfirmed.', '由 IHG One Rewards Traveler 改名；超市新增 3 倍，账单类 3 倍至 2026 年底；2027 年起第 4 晚免费须每个自然年消费 $5,000。年度奖励积分过渡待确认。', '由 IHG One Rewards Traveler 更名；超市新增 3 倍，帳單類 3 倍至 2026 年底；2027 年起第 4 晚免費須每個曆年消費 $5,000。年度獎勵點數過渡待確認。') }],
    sources: ['https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/one-rewards', 'https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/traveler', 'https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0306_Web.pdf', 'https://www.chase.com/personal/credit-cards/ihg/onerewards', 'https://media.chase.com/news/ihg-premier-select-card-portfolio-updates', 'https://www.instacart.com/p/chase-cobrands', 'https://static.chasecdn.com/content/services/structured-document/document.en.pdf/card/benefits-center/product-benefits-guide-pdf/BGC11364_v2.pdf'],
    asOf: '2026-12',
  },
  {
    id: 'chase-marriott-boundless',
    issuer: 'chase',
    name: 'Marriott Bonvoy Boundless Credit Card',
    bank: 'JPMorgan Chase Bank, N.A.',
    short: 'Marriott Boundless',
    nick: L('Marriott Boundless', '万豪 Boundless', '萬豪 Boundless'),
    formerly: ['Marriott Rewards Premier Plus Credit Card'],
    network: 'visa',
    kind: 'personal',
    fee: 95,
    program: 'marriott',
    face: ['#28446f', '#101f3b'],
    earn: [
      { rate: 6, cats: ['marriott'], note: L('Hotels in Marriott Bonvoy (up to 17x in total with member and Silver Elite points)', '万豪旗下的酒店（加上会员和银卡会籍的积分，最多一共 17x）', '萬豪旗下的飯店（加上會員和銀卡會籍的點數，最多一共 17x）') },
      { rate: 3, cats: ['groceries', 'gas', 'dining'], note: L('Grocery stores, gas stations and restaurants', '超市、加油站、餐厅', '超市、加油站、餐廳'), key: 'everyday3', limit: { usd: 6000, per: 'statementYear' },
        // 本轮已读 RPA0513：首年到当年 12 月账单日，此后为两个 12 月账单日之间的 12 个账单周期。
        cap: L('First $6,000 combined, then 2x. First year ends at the December statement date; thereafter, 12 billing cycles after each December statement date through the next December statement date.',
          '合计前 $6,000，超过的 2x；首年从开户日至当年 12 月账单日，此后从 12 月账单日之后至下一年 12 月账单日，共 12 个账单周期。', '合計前 $6,000，超過的 2x；首年從開卡日至當年 12 月帳單日，此後從 12 月帳單日之後至下一年 12 月帳單日，共 12 個帳單週期。'),
        src: ['https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0513_Web.pdf'] },
      { rate: 2, cats: ['other'] },
    ],
    benefits: [
      {
        key: 'fnr', name: L('Free Night Award', '免费房晚', '免費住宿券'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true, worth: 250,
        note: L('One 35,000-point standard-room night after each anniversary; allow 8 weeks. Currently you may add up to 25,000 points. Valid 12 months; resort fees and incidentals are extra. Account must be open and not in default at the anniversary.',
          '每个开卡周年后给一张 35,000 积分标准房券，最多等 8 周；目前可再补最多 25,000 积分。有效期 12 个月，度假村费和杂费另付；周年时账户须开立且无违约。',
          '每個開卡週年後給一張 35,000 點標準客房住宿券，最多等 8 週；目前可再補最多 25,000 點。有效期 12 個月，度假村費及雜費另付；週年時帳戶須開立且無違約。'),
        src: ['https://marriott.chase.com/boundless/benefits', 'https://www.marriott.com/offers/free-night-award-OFF-206324'],
      },
      {
        key: 'airline', name: L('Airline statement credit', '航空消费返还', '航空消費回饋'), value: 50, period: 'half',
        who: 'cohort', opened: { until: '2026-01-07' }, from: '2026-01-01', until: '2026-12-31', enroll: true, holder: 'account', optGroup: 'boundlessAirline',
        cond: L('Eligible existing cardmembers by January 7, 2026 only. Activate once online or by phone; spend $250 directly with airlines in each calendar half of 2026. Account must be open and not in default; product changes are ineligible.',
          '仅限截至 2026-01-07 已持卡且符合资格者；须网上或电话一次性登记，2026 年每个自然半年向航空公司直接消费满 $250。账户须开立且无违约，转卡不适用。',
          '僅限截至 2026-01-07 已持卡且符合資格者；須於網路或電話一次登錄，2026 年每個自然半年向航空公司直接消費滿 $250。帳戶須開立且無違約，轉卡不適用。'),
        note: L('Up to $100 total in 2026; allow 6–8 weeks. Transaction date must fall in the qualifying half. Refunds, cancellations, modifications or closing within 90 days of a credit can reverse it.',
          '2026 年合计最多 $100，最多等 6–8 周；交易日期须在对应半年内。退款、取消、修改交易，或收到返还后 90 天内关卡，可能追回返还。',
          '2026 年合計最多 $100，最多等 6–8 週；交易日期須在對應半年內。退款、取消、修改交易，或收到回饋後 90 天內停卡，可能追回回饋。'),
        src: ['https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless'],
      },
      {
        key: 'airlineNew', name: L('Airline credit for eligible 2026 applications', '2026 年指定申请批次航空返还', '2026 年指定申請批次航空回饋'), value: 50, period: 'once',
        who: 'cohort', opened: { from: '2026-06-04', until: '2026-12-31' }, from: '2026-06-04', until: '2026-12-31', holder: 'account', optGroup: 'boundlessAirline',
        cond: L('Applied June 4–December 31, 2026 with this published offer and activated the card; registration is automatic. Other personal application offers may differ.',
          '仅限 2026-06-04 至 2026-12-31 按此公开 offer 申请并激活的账户，自动登记；个人申请时的其他 offer 可能不同。',
          '僅限 2026-06-04 至 2026-12-31 依此公開 offer 申請並啟用的帳戶，自動登錄；個人申請時的其他 offer 可能不同。'),
        note: L('Spend $250 directly with airlines during June 4–December 31, 2026 for a $50 statement credit. This entire window has one $50 allowance, not separate June and July–December allowances.',
          '2026-06-04 至 2026-12-31 向航空公司直接消费满 $250，返还 $50；整个期间只有一份 $50，不在 7 月另重置一次。',
          '2026-06-04 至 2026-12-31 向航空公司直接消費滿 $250，回饋 $50；整個期間只有一份 $50，不於 7 月另重置一次。'),
        src: ['https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless'],
      },
      {
        key: 'airlineNew', name: L('Airline credit for eligible 2026 applications', '2026 年指定申请批次航空返还', '2026 年指定申請批次航空回饋'), value: 50, period: 'half',
        who: 'cohort', opened: { from: '2026-06-04', until: '2026-12-31' }, from: '2027-01-01', until: '2027-06-30', holder: 'account', optGroup: 'boundlessAirline',
        cond: L('The second window of the offer for eligible June 4–December 31, 2026 applications; not an ongoing credit for every Boundless account.',
          '仅为 2026-06-04 至 2026-12-31 指定申请 offer 的第二个期间，不是所有 Boundless 账户长期都有的额度。',
          '僅為 2026-06-04 至 2026-12-31 指定申請 offer 的第二個期間，不是所有 Boundless 帳戶長期都有的額度。'),
        note: L('Spend another $250 directly with airlines January 1–June 30, 2027 for a second $50 statement credit. The two windows together are capped at $100.',
          '2027-01-01 至 2027-06-30 再向航空公司直接消费满 $250，另返还 $50；两个期间合计最多 $100。',
          '2027-01-01 至 2027-06-30 再向航空公司直接消費滿 $250，另回饋 $50；兩個期間合計最多 $100。'),
        src: ['https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless'],
      },
    ],
    // 消费达标：定级房晚只算会籍资格，不是可以兑住宿的免费房券；每 $5,000 那一条条款没写累计从什么时候重新算，按用户填的累计算、不自动清零
    goals: [
      { key: 'eliteNights', name: L('Elite Night Credits from spending', '消费换定级房晚', '消費換資格晚數'), kind: 'eliteNight', period: 'open', every: 5000,
        reward: L('1 Elite Night Credit', '1 个定级房晚', '1 個資格晚數'), holder: 'primary', src: ['https://marriott.chase.com/boundless/benefits'],
        note: L('1 Elite Night Credit for every $5,000 of net purchases, without a cap. These count toward Marriott Bonvoy status; they are not Free Night Awards.',
          '每净消费 $5,000 得 1 个定级房晚，无上限。定级房晚只算万豪会籍资格，不是免费房券。',
          '每淨消費 $5,000 得 1 個資格晚數，無上限。資格晚數只計入萬豪會籍資格，不是免費住宿券。') },
      { key: 'gold', name: L('Gold Elite from spending', '消费达标升金卡', '消費達標升金卡'), kind: 'status', period: 'year', steps: [35000],
        rewards: [L('Gold Elite status', '金卡会籍', '金卡會籍')], holder: 'primary', src: ['https://marriott.chase.com/boundless/benefits'],
        note: L('Net purchases January 1–December 31; late postings may count in the next year. Allow 8 weeks; account open and not in default.',
          '1 月 1 日至 12 月 31 日的净消费，延迟入账可能计入次年；最多等 8 周，账户须开立且无违约。',
          '1 月 1 日至 12 月 31 日的淨消費，延遲入帳可能計入次年；最多等 8 週，帳戶須開立且無違約。') },
      { key: 'annualNights', name: L('15 Elite Night Credits each year', '每年 15 个定级房晚', '每年 15 個資格晚數'), kind: 'eliteNight', period: 'year', deposit: true,
        reward: L('15 Elite Night Credits', '15 个定级房晚', '15 個資格晚數'), holder: 'primary', src: ['https://marriott.chase.com/boundless/benefits'],
        note: L('No spending needed: deposited by March 1 for ongoing accounts. Record it once it appears in your Marriott Bonvoy account.',
          '不用消费：持续持卡的账户 3 月 1 日前到账。在万豪账户里看到后在这里记下。',
          '不用消費：持續持卡的帳戶 3 月 1 日前入帳。在萬豪帳戶裡看到後在這裡記下。') },
    ],
    perks: [
      statusPerk(MAR_SILVER),
      statusPerk(L('15 Elite Night Credits per calendar year, deposited by March 1 for ongoing accounts. Primary cardmember with an open card and linked active membership only; consumer cards do not stack, but one eligible business card can.',
        '每自然年 15 个定级房晚，持续持卡于 3 月 1 日前到账；须为主卡人、卡账户开立且关联有效会员。个人卡之间不叠加，可叠加一张合格商业卡。',
        '每曆年 15 個資格晚數，持續持卡於 3 月 1 日前入帳；須為正卡持卡人、卡帳戶開立且連結有效會員。個人卡之間不累加，可累加一張合格商務卡。')),
      NO_FTF,
      statusPerk(L('Activate 12 months of complimentary DashPass by December 31, 2027 (activation window starts February 1, 2025); then auto-renews at the current paid rate unless canceled. Add this card directly and use it for eligible orders; U.S. activation required, third-party wallets excluded.',
        '2025-02-01 至 2027-12-31 激活可享 12 个月免费 DashPass，之后按当时价格自动付费续订，须自行取消。须直接添加本卡并用于合格订单，在美国激活，不适用第三方钱包。',
        '2025-02-01 至 2027-12-31 啟用可享 12 個月免費 DashPass，之後依當時價格自動付費續訂，須自行取消。須直接新增本卡並用於合格訂單，在美國啟用，不適用第三方錢包。')),
      coverPerk(L("Auto rental coverage: up to $60,000 for rentals up to 31 consecutive days; pay the entire rental with this card and/or eligible rewards and decline rental-company collision coverage. Secondary in the U.S., primary abroad where available; exclusions apply.",
        "租车险：最高 $60,000、最长连续 31 天；用本卡及／或合格奖励付全额租金并拒绝租车公司碰撞险。美国境内为次要保障，适用境外地区为主要保障；有除外条件。",
        "租車險：最高 $60,000、最長連續 31 天；用本卡及／或合格獎勵付全額租金並拒絕租車公司碰撞險。美國境內為次要保障，適用境外地區為主要保障；有除外條件。")),
      coverPerk(L("Baggage delay insurance: delays over 6 hours, essentials up to $100 a day for up to 5 days.",
        "行李延误险：延误超过 6 小时，必需品每天最高 $100，最多 5 天。",
        "行李延誤險：延誤超過 6 小時，必需品每天最高 $100，最多 5 天。")),
      coverPerk(L("Travel accident insurance: up to $500,000 for covered transportation paid with this card.",
        "旅行意外险：用本卡付的合格交通，最高 $500,000。",
        "旅遊意外險：用本卡付的合格交通，最高 $500,000。")),
      coverPerk(L("Lost luggage reimbursement: up to $3,000 per traveler (New York: $2,000 per bag and $10,000 per trip for all travelers).",
        "行李遗失：每位旅客最高 $3,000（纽约另有每件 $2,000、每程合计 $10,000 的上限）。",
        "行李遺失：每位旅客最高 $3,000（紐約另有每件 $2,000、每程合計 $10,000 的上限）。")),
      coverPerk(L("Trip delay reimbursement: delays over 12 hours or requiring an overnight stay, up to $500 per traveler.",
        "行程延误：延误超过 12 小时或需要过夜，每位旅客最高 $500。",
        "行程延誤：延誤超過 12 小時或需要過夜，每位旅客最高 $500。")),
      coverPerk(L("Extended warranty: eligible U.S. warranties of 3 years or less get 1 more year, up to 4 years from purchase.",
        "延长保修：原保修 3 年以内的合格美国保修延长 1 年，最长到购买后 4 年。",
        "延長保固：原保固 3 年以內的合格美國保固延長 1 年，最長到購買後 4 年。")),
      coverPerk(L("Purchase protection: damage or theft of eligible new purchases within 120 days, up to $500 per item (New York: 90 days).",
        "购物保障：新买的合格物品 120 天内损坏或失窃，每件最高 $500（纽约 90 天）。",
        "購物保障：新買的合格物品 120 天內損壞或失竊，每件最高 $500（紐約 90 天）。")),
      L("Roadside assistance, travel and emergency assistance, and Visa Signature Concierge: dispatch and referrals; you pay for the services.",
        "道路救援、旅行紧急援助、Visa Signature 礼宾：帮忙派遣或转介，服务费用自己付。",
        "道路救援、旅遊緊急援助、Visa Signature 禮賓：協助派遣或轉介，服務費用自付。"),
      L("Complimentary hotel Wi-Fi for the primary cardmember.",
        "免费酒店网络（主卡人）。",
        "免費飯店網路（正卡持卡人）。"),
    ],
    tips: [
      FNR_EXPIRES,
      L('After holding a Chase Marriott card for a year you can ask to product change to The Ritz-Carlton card, which is closed to new applicants.', '持有 Chase 的万豪卡满一年后，可以打电话升级成 The Ritz-Carlton 卡（栗子卡不接受新申请）。', '持有 Chase 的萬豪卡滿一年後，可以打電話升級成 The Ritz-Carlton 卡（栗子卡不接受新申請）。'),
      L("Free night awards can currently be topped up with up to 25,000 points.",
        "房券目前最多可以补 25,000 积分。",
        "住宿券目前最多可以補 25,000 點。"),
    ],
    // 待确认：会影响现在怎么用的缺口，卡片页写在对应项目旁边
    pending: [
      { on: 'perks', text: L("remaining insurance exclusions and claim conditions not yet fully compared with the BGC11398 guide",
        "已找到 BGC11398 指南；保险除外条款及理赔条件尚未全部逐项对照",
        "已找到 BGC11398 指南；保險除外條款及理賠條件尚未全部逐項對照") },
    ],
    sources: ['https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless',
      'https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0513_Web.pdf',
      'https://marriott.chase.com/boundless/benefits',
      'https://www.marriott.com/offers/free-night-award-OFF-206324',
      'https://help.doordash.com/en-us/consumers/article/chase-partnership',
      'https://www.chasebenefits.com/marriott',
      'https://www.chasebenefits.com/K113-003/pdf/BGC11398_v2.pdf'],
    asOf: '2026-12',
  },
  {
    id: 'chase-marriott-bold',
    issuer: 'chase',
    name: 'Marriott Bonvoy Bold Credit Card',
    short: 'Marriott Bold',
    nick: L('Marriott Bold', '万豪 Bold', '萬豪 Bold'),
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'marriott',
    face: ['#4f8cc0', '#265a86'],
    earn: [
      { rate: 3, cats: ['marriott'], note: L('Hotels in Marriott Bonvoy (up to 14x in total with member and Silver Elite points)', '万豪旗下的酒店（加上会员和银卡会籍的积分，最多一共 14x）', '萬豪旗下的飯店（加上會員和銀卡會籍的點數，最多一共 14x）') },
      { rate: 2, cats: ['groceries', 'streaming', 'phone'], note: L('Grocery stores, select streaming, and internet, cable and phone; rideshare and select food delivery earn 2x too', '超市、指定流媒体、网费有线电视电话费；打车和指定的外卖平台也是 2x', '超市、指定串流服務、網路有線電視電信費；叫車和指定的外送平台也是 2x') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      statusPerk(MAR_SILVER),
      NO_FTF,
    ],
    tips: [
      L('No annual fee; you can product change up to the Boundless (and from there to The Ritz-Carlton card).', '免年费；以后可以升级成 Boundless（再升级成栗子卡）。', '免年費；以後可以升級成 Boundless（再升級成栗子卡）。'),
    ],
    sources: ['https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/bold'],
    asOf: '2026-06',
  },
  // 不接受新申请（只能从别的 Chase 万豪卡升级），但有人还拿着，照样要追踪福利
  {
    id: 'chase-ritz-carlton',
    issuer: 'chase',
    name: 'The Ritz-Carlton Credit Card',
    short: 'Ritz-Carlton',
    nick: L('Ritz card', '栗子卡', '栗子卡'),
    formerly: ['The Ritz-Carlton Rewards Credit Card'],
    network: 'visa',
    kind: 'personal',
    fee: 450,
    program: 'marriott',
    face: ['#2b2f45', '#10121c'],
    earn: [
      { rate: 6, cats: ['marriott'], note: L('The Ritz-Carlton and other Marriott Bonvoy hotels', '丽思卡尔顿和万豪旗下的其他酒店', '麗思卡爾頓和萬豪旗下的其他飯店') },
      { rate: 3, cats: ['dining', 'flights', 'carRental'], note: L('Restaurants, flights booked directly with airlines, and car rentals', '餐厅、直接向航空公司买的机票、租车', '餐廳、直接向航空公司買的機票、租車') },
      { rate: 2, cats: ['other'] },
    ],
    benefits: [
      {
        key: 'airline', name: L('Airline incidentals credit', '航空杂费额度', '航空雜費額度'), value: 300, period: 'year',
        note: L('Up to $300 back each calendar year on airline incidental fees: checked bags, seat upgrades, lounge day passes, inflight purchases (not tickets).',
          '每个自然年最多 $300：航空公司的杂费返还（托运行李、升舱、休息室单次票、机上消费；机票本身不算）。',
          '每個日曆年最多 $300：航空公司的雜費回饋（託運行李、升等、貴賓室單次票、機上消費；機票本身不算）。'),
      },
      {
        key: 'fnr', name: L('Free Night Award', '免费房晚', '免費住宿券'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true, worth: 500,
        note: L('One free night after each card anniversary at hotels up to 85,000 points a night; you can add up to 15,000 of your own points.',
          '每个开卡周年日后给一张免费房晚：每晚 85,000 积分以内的酒店能用，可以自己再加最多 15,000 积分。',
          '每個開卡週年日後給一張免費住宿券：每晚 85,000 點以內的飯店能用，可以自己再加最多 15,000 點。'),
      },
      ge(120),
    ],
    perks: [
      L('Priority Pass Select with unlimited visits for you and up to two guests', 'Priority Pass Select：本人不限次数，可带两位客人', 'Priority Pass Select：本人不限次數，可帶兩位同行者'),
      L('Authorized users at no extra cost, each with their own Priority Pass', '附属卡免费，每张附属卡也有自己的 Priority Pass', '附卡免費，每張附卡也有自己的 Priority Pass'),
      statusPerk(L('Marriott Bonvoy Gold Elite status and 15 Elite Night Credits each year', '万豪金卡会籍，每年送 15 个定级房晚', '萬豪金卡會籍，每年送 15 個資格晚數')),
      L("$100 property credit on paid stays of 2+ nights at The Ritz-Carlton or St. Regis booked with the card's special rate", '用卡专属的价格订丽思卡尔顿、瑞吉，付费住 2 晚以上给 $100 酒店消费额度', '用卡片專屬的價格訂麗思卡爾頓、瑞吉，付費住 2 晚以上給 $100 飯店消費額度'),
      NO_FTF,
    ],
    tips: [
      L('Closed to new applicants: the only way in is a product change from another Chase Marriott card (usually the Boundless, after holding it a year).', '不接受新申请：只能从别的 Chase 万豪卡升级过来（一般是持有 Boundless 满一年后打电话升级）。', '不接受新申請：只能從別的 Chase 萬豪卡升級過來（一般是持有 Boundless 滿一年後打電話升級）。'),
      FNR_EXPIRES,
    ],
    sources: ['https://www.marriott.com/credit-cards.mi'],
    asOf: '2026-06',
  },
  {
    id: 'chase-amazon-prime',
    issuer: 'chase',
    name: 'Prime Visa',
    short: 'Prime Visa',
    nick: L('Amazon Prime card', '亚马逊 Prime 卡', '亞馬遜 Prime 卡'),
    aliases: ['Amazon Prime Visa'],
    formerly: ['Amazon Prime Rewards Visa Signature Card'],
    network: 'visa',
    kind: 'personal',
    fee: 0,
    program: 'cash',
    face: ['#2e3a48', '#121920'],
    earn: [
      { rate: 5, cats: ['amazon'], note: L('Amazon.com, Amazon Fresh and Whole Foods Market (with an eligible Prime membership)', 'Amazon.com、Amazon Fresh 和 Whole Foods Market（要有 Prime 会员）', 'Amazon.com、Amazon Fresh 和 Whole Foods Market（要有 Prime 會員）') },
      { rate: 5, cats: ['portal'], portal: true, note: CHASE_TRAVEL },
      { rate: 2, cats: ['dining', 'gas', 'transit'], note: L('Restaurants, gas stations, and local transit and commuting (including rideshare)', '餐厅、加油站、市内交通和通勤（含打车）', '餐廳、加油站、市內交通和通勤（含叫車）') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [],
    perks: [
      L('No annual fee (you need a Prime membership)', '免年费（要有 Prime 会员）', '免年費（要有 Prime 會員）'),
      coverPerk(PROTECT),
      NO_FTF,
    ],
    tips: [
      L('Rewards come as points worth 1¢ each: spend them at Amazon checkout or redeem them as a statement credit.', '奖励是每点 1¢ 的积分：在 Amazon 结账时直接抵，或者换成账单返现。', '回饋是每點 1¢ 的點數：在 Amazon 結帳時直接折抵，或者換成帳單回饋。'),
    ],
    sources: ['https://www.amazon.com/dp/BT00LN946S'],
    asOf: '2026-06',
  },
  {
    id: 'chase-aeroplan',
    issuer: 'chase',
    name: 'Aeroplan Credit Card',
    short: 'Aeroplan',
    nick: L('Aeroplan card', '加航卡', '加航卡'),
    network: 'visa',
    kind: 'personal',
    fee: 95,
    program: 'aeroplan',
    face: ['#3d2c2e', '#141011'],
    earn: [
      { rate: 3, cats: ['groceries'], note: L('Grocery stores', '超市', '超市') },
      { rate: 3, cats: ['dining'], note: DINING },
      { rate: 3, cats: ['aircanada'], note: L('Purchases made directly with Air Canada', '直接向加拿大航空买的机票和消费', '直接向加拿大航空買的機票和消費') },
      { rate: 1, cats: ['other'] },
    ],
    benefits: [ge(120)],
    perks: [
      L('First checked bag free on Air Canada for you and up to 8 companions on the same reservation', '加拿大航空的航班：本人和同一订单最多 8 位同伴第一件托运行李免费', '加拿大航空的航班：本人和同一訂單最多 8 位同行者第一件託運行李免費'),
      statusPerk(L('Aeroplan 25K status for the rest of the year you open the card and the next calendar year; earn it again each calendar year you spend $15,000', '开卡当年剩下的时间和下一个自然年有 Aeroplan 25K 会籍；以后每个自然年消费满 $15,000 再给', '開卡當年剩下的時間和下一個日曆年有 Aeroplan 25K 會籍；之後每個日曆年消費滿 $15,000 再給')),
      L('500 bonus points for every $2,000 spent in a calendar month (up to 1,500 a month)', '每个自然月每消费 $2,000 多给 500 积分（每月最多 1,500）', '每個日曆月每消費 $2,000 多給 500 點（每月最多 1,500）'),
      NO_FTF,
    ],
    tips: [
      L('Chase Ultimate Rewards transfer to Aeroplan 1:1, so it pairs well with a Sapphire card.', 'Chase 的 UR 可以 1:1 转到 Aeroplan，适合和 Sapphire 搭配用。', 'Chase 的 UR 可以 1:1 轉到 Aeroplan，適合和 Sapphire 搭配使用。'),
    ],
    sources: ['https://creditcards.chase.com/travel-credit-cards/aeroplan-credit-card'],
    asOf: '2026-06',
  },
].map(card => {
  if (!DOORDASH_COBRAND_CARDS.has(card.id)) return card;
  const instacart = COBRAND_CARDS.has(card.id);
  const benefits = card.benefits.map(b => instacart && b.key === 'instacart' ? { ...b, holder: /** @type {const} */ ('primary'), src: [...new Set([...(b.src || []), COBRAND_INSTACART])] } : b);
  if (instacart && !benefits.some(b => b.key === 'instacart')) benefits.push(coBrandInstacart());
  if (!benefits.some(b => b.key === 'doordash')) benefits.push(coBrandDoorDash(false), coBrandDoorDash(true));
  return { ...card, benefits, sources: [...new Set([...card.sources, ...(instacart ? [COBRAND_INSTACART] : []), COBRAND_DOORDASH])] };
}));
