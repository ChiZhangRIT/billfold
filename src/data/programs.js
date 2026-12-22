// @ts-check
// 积分 / 返现：攒的是什么、默认每点值多少美分（cpp；用户在「设置 → 积分估值」里改，存在同步的设置 cpp.<键>）、怎么花最划算、转点伙伴。
// unit：'pt' 点数（攒点规则的 rate 是每美元几点）；'cash' 返现（rate 是百分之几，每点 1¢）。
// 键只能加，不能改名、不能删（资料库的卡、用户改过的估值都记着它）。
// cpp 的依据：2025–2026 年几家常见估值（The Points Guy 偏高、NerdWallet 偏低、Frequent Miler 居中）里取居中偏保守的数。能转点的积分（UR、MR、TY、
// Capital One、Bilt）按「手上有能转点的卡、也会去转」算：只有免年费卡、只换现金的人要在设置里改成 1，不然「用哪张卡」会把这些卡排得太靠前。
// redeem 按划算程度排（好的在前）；value 只是大概（同一种用法订到的东西不同，差得很多）。partners 只写从这种积分「转出去」的伙伴和比例：
// 卡片页「怎么花点」讲的是手上的积分能换成什么，航空、酒店积分从哪里转进来写在 tips。
// expiry：积分什么时候过期（没写 = 还没核对，不是不会过期）；promos：写明了起止的限时活动（不凭记忆写，只照官网写）；sources：积分计划的官方出处（核对时补）。
// 只凭 2026 年 6 月以前的知识写；会变、拿不准的写「以 … 为准」，每周核对（docs/CATALOG.md「定期核对」）时一起看。
import { L } from './l.js';

/** @typedef {import('./l.js').Text} Text */
/** 限时活动（转点加成、限时比例）：写明了起止的才写，过了 until 就不显示（留着当记录） @typedef {{ name: Text, from?: string, until: string, src: string }} Promo */
/**
 * @typedef {{ name: Text, unit: 'pt' | 'cash', cpp: number, redeem: readonly { name: Text, note: Text, value: Text | string }[],
 *   partners?: readonly string[], expiry?: Text, promos?: readonly Promo[], tips?: readonly Text[], pending?: readonly { on: string, text: Text }[], sources?: readonly string[] }} Program
 * pending：会影响现在怎么用的待确认（on 是 redeem:<序号> / partners / expiry），卡片页写在那一项旁边；历史日期、核对清单这类内部的不写在这里
 */

// 几种积分共用的说法：同一句话三种语言只写一次，改的时候不会漏掉一处
const VARIES = L('Varies', '看情况', '看情況');
const UNDER_1C = L('Usually under 1¢ each.', '一般每点不到 1¢。', '通常每點不到 1¢。');

/** @type {Readonly<Record<string, Program>>} */
export const PROGRAMS = Object.freeze({
  ur: {
    name: L('Chase Ultimate Rewards', 'Chase 积分（UR）', 'Chase 點數（UR）'), unit: 'pt', cpp: 1.5,
    redeem: [
      {
        name: L('Transfer to World of Hyatt', '转凯悦（World of Hyatt）订房', '轉凱悅（World of Hyatt）訂房'), value: '1.5–2.5¢',
        note: L('World of Hyatt transfers are 4:3 for Sapphire Preferred, Ink Business Preferred, Ink Plus and Corporate Flex from October 1, 2026; Preferred applications from June 15, 2026 used 4:3 immediately. Other eligible cards: confirm the current ratio with Chase. Transfers are final, in 1,000-point increments; allow up to 7 business days. Value estimates depend on the transfer ratio and award booked.',
          '2026-10-01 起，Sapphire Preferred、Ink Business Preferred、Ink Plus、Corporate Flex 转凯悦为 4:3；2026-06-15 起申请的 Preferred 提前适用。其他合格卡须到 Chase 确认比例。以 1,000 点为单位，转出不可撤销，最多预留 7 个工作日；估值取决于转点比例及实际兑换。',
          '2026-10-01 起，Sapphire Preferred、Ink Business Preferred、Ink Plus、Corporate Flex 轉凱悅為 4:3；2026-06-15 起申請的 Preferred 提前適用。其他合格卡須到 Chase 確認比例。以 1,000 點為單位，轉出不可撤銷，最多預留 7 個工作日；估值取決於轉點比例及實際兌換。'),
      },
      {
        name: L('Transfer to airlines', '转航空公司里程', '轉航空公司哩程'), value: '1.2–2.0¢',
        note: L("1:1 to United, Southwest, Air Canada Aeroplan, Flying Blue, British Airways, Virgin Atlantic and more. Find award seats before you transfer: transfers can't be reversed.",
          '1:1 转 United、Southwest、加航 Aeroplan、法荷航 Flying Blue、英航、维珍等。先查到有里程票再转：转出去就退不回来。',
          '1:1 轉 United、Southwest、加航 Aeroplan、法荷航 Flying Blue、英航、維珍等。先查到有兌換機票再轉：轉出去就退不回來。'),
      },
      {
        name: L('Chase Travel with Points Boost', 'Chase Travel 订旅行（Points Boost）', 'Chase Travel 訂旅遊（Points Boost）'), value: '1–2¢',
        note: L('Since 2025, flights and hotels marked Points Boost get up to 2¢ a point with Sapphire Reserve and up to 1.5¢ with Sapphire Preferred; everything else is 1¢. Points earned on older cards before the change keep the old fixed rate for a while (dates per Chase).',
          '2025 年起，Chase Travel 里标着 Points Boost 的机票、酒店：Sapphire Reserve 每点最高 2¢，Sapphire Preferred 最高 1.5¢；别的都是 1¢。改版前的老卡在改版前攒的点，还能按旧的固定倍数用一段时间（日期以 Chase 为准）。',
          '2025 年起，Chase Travel 裡標著 Points Boost 的機票、飯店：Sapphire Reserve 每點最高 2¢，Sapphire Preferred 最高 1.5¢；其他都是 1¢。改版前的舊卡在改版前累積的點數，還能按舊的固定倍數用一段時間（日期以 Chase 為準）。'),
      },
      {
        name: L('Cash back or statement credit', '换现金 / 抵账单', '換現金／折抵帳單'), value: '1¢',
        note: L('1¢ a point into a bank account or as a statement credit. Works on every UR card, even Freedom or Ink Cash on their own.',
          '每点 1¢，存进银行账户或者抵账单；每张 UR 卡都行，只有 Freedom、Ink Cash 也可以。',
          '每點 1¢，存入銀行帳戶或折抵帳單；每張 UR 卡都可以，只有 Freedom、Ink Cash 也行。'),
      },
      {
        name: L('Gift cards', '礼品卡', '禮物卡'), value: '1¢',
        note: L('Usually 1¢ a point; some brands go on sale now and then.', '一般每点 1¢，有的牌子偶尔打折。', '通常每點 1¢，有些品牌偶爾打折。'),
      },
      {
        name: L('Amazon Shop with Points', '在亚马逊用积分付款', '在亞馬遜用點數付款'), value: '0.8¢',
        note: L('Only 0.8¢ a point. Cash out at 1¢ and pay with the card instead.', '每点只值 0.8¢：不如换成现金、再刷卡买。', '每點只值 0.8¢：不如換成現金、再刷卡買。'),
      },
      {
        name: L('Pay Yourself Back', 'Pay Yourself Back 抵消费', 'Pay Yourself Back 折抵消費'), value: VARIES,
        note: L('Statement credit against eligible purchases; categories, rates and deadlines depend on the card and current offer. Confirm in Ultimate Rewards before redeeming.', '对合格消费申请账单抵扣，类别、比例及期限依卡和当前条款而定，兑换前在 Ultimate Rewards 确认。', '對合格消費申請帳單折抵，類別、比例及期限依卡片和目前條款而定，兌換前在 Ultimate Rewards 確認。'),
      },
      {
        name: L('PayPal Pay with Points', 'PayPal 用积分付款', 'PayPal 用點數付款'), value: VARIES,
        note: L('Use points on eligible PayPal checkouts; enrollment and merchant terms apply, and value may be below cash redemption.', '在合格 PayPal 结账时使用积分，须符合关联及商户条款，价值可能低于换现金。', '在合格 PayPal 結帳時使用點數，須符合連結及商家條款，價值可能低於換現金。'),
      },
      {
        name: L('The Shops at Chase / Apple', 'The Shops at Chase / Apple 购物', 'The Shops at Chase / Apple 購物'), value: VARIES,
        note: L('Use points for all or part of eligible Apple purchases at The Shops at Chase; current checkout terms determine value.', '在 The Shops at Chase 用积分付全部或部分合格 Apple 消费，比例以当次结账条款为准。', '在 The Shops at Chase 用點數付全部或部分合格 Apple 消費，比例以當次結帳條款為準。'),
      },
      {
        name: L('Experiences and Chase Dining', '体验活动及 Chase Dining', '體驗活動及 Chase Dining'), value: VARIES,
        note: L('Select cards can redeem for curated events and dining experiences; availability and redemption terms vary.', '部分卡可兑换精选活动及餐饮体验，供应及兑换条款不一。', '部分卡片可兌換精選活動及餐飲體驗，供應及兌換條款不一。'),
      },
      {
        name: L('Invest Your Points', 'Invest Your Points 投资', 'Invest Your Points 投資'), value: VARIES,
        note: L('Announced September 16, 2026: eligible cardmembers can redeem points for cash to invest in an eligible J.P. Morgan Self-Directed Investing or advisor-managed taxable account. Confirm eligibility and the current cash conversion before redeeming.', '2026-09-16 公告：合格持卡人可将积分换现金，投到合格 J.P. Morgan 自助投资或顾问管理的应税账户；兑换前确认资格及当前现金比例。', '2026-09-16 公告：合格持卡人可將點數換現金，投到合格 J.P. Morgan 自助投資或顧問管理的應稅帳戶；兌換前確認資格及目前現金比例。'),
      },
    ],
    partners: ['World of Hyatt 4:3 (Preferred / Ink Preferred / Ink Plus / Corporate Flex; other cards: confirm with Chase)', 'United MileagePlus 1:1', 'Southwest Rapid Rewards 1:1', 'Air Canada Aeroplan 1:1', 'Air France-KLM Flying Blue 1:1',
      'The British Airways Club (formerly Executive Club) 1:1', 'Aer Lingus AerClub 1:1', 'Iberia Club (formerly Iberia Plus) 1:1', 'Virgin Atlantic Flying Club 1:1', 'Singapore KrisFlyer 1:1',
      'JetBlue TrueBlue 1:1', 'IHG One Rewards 1:1', 'Marriott Bonvoy 1:1', 'Wyndham Rewards (confirm ratio with Chase)'],
    expiry: L('Points do not expire while the account remains open. Misuse, fraud or specified account-status changes can forfeit points immediately. Under the Preferred rewards agreement, other closures or program cancellation allow at least 30 days to use points; legal exceptions may require cash redemption. Check the agreement for your card.', '账户保持开立时积分不过期；违规、欺诈或指定账户状态变化可立即失去积分。Preferred 奖励协议对其他原因关户或计划终止给予至少 30 天使用期，法律例外可能要求转为现金抵账单；以对应卡的协议为准。', '帳戶保持開立時點數不過期；違規、詐欺或指定帳戶狀態變化可立即失去點數。Preferred 獎勵協議對其他原因停卡或計畫終止給予至少 30 天使用期，法律例外可能要求轉為現金折抵帳單；以對應卡片的協議為準。'),
    // 待确认：会影响现在怎么用的缺口，卡片页「怎么花点」里写在那一项旁边
    pending: [
      { on: 'redeem:5', text: L('The earlier Ink customer terms quoted 0.8¢ per point at Amazon and PayPal; the current source redirects without that quote. Current rates for Ink and personal cards remain unconfirmed.',
        '先前 Ink 客户条款列 Amazon 和 PayPal 每点 0.8¢；当前出处转页后未列该比例，Ink 及个人卡当前比例仍待确认。',
        '先前 Ink 客戶條款列 Amazon 和 PayPal 每點 0.8¢；目前出處轉頁後未列該比例，Ink 及個人卡片目前比例仍待確認。') },
      { on: 'redeem:2', text: L('The Preferred legacy travel redemption dates remain unconfirmed; the Reserve announcement confirms only Reserve. Keep the existing description pending Preferred-specific terms.',
        'Preferred 旧积分旅行兑换的过渡日期仍待确认；Reserve 公告只确认 Reserve，保留既有说明并待查 Preferred 专项条款。',
        'Preferred 舊點數旅遊兌換的過渡日期仍待確認；Reserve 公告只確認 Reserve，保留既有說明並待查 Preferred 專項條款。') },
    ],
    tips: [
      L('Freedom Flex, Freedom Unlimited, Ink Cash and Ink Unlimited points can only be transferred after you combine them (free, on chase.com) into a Sapphire Preferred, Sapphire Reserve, Sapphire Reserve for Business or Ink Preferred. With only no-fee cards, set this to 1¢ in Settings → Point values.',
        'Freedom Flex、Freedom Unlimited、Ink Cash、Ink Unlimited 攒的点，要先合并到 Sapphire Preferred、Sapphire Reserve、Sapphire Reserve for Business 或 Ink Preferred（在 chase.com 上免费合并）才能转点；只有免年费卡的话，在「设置 → 积分估值」里改成 1¢。',
        'Freedom Flex、Freedom Unlimited、Ink Cash、Ink Unlimited 累積的點數，要先合併到 Sapphire Preferred、Sapphire Reserve、Sapphire Reserve for Business 或 Ink Preferred（在 chase.com 上免費合併）才能轉點；只有免年費卡的話，在「設定 → 點數估值」裡改成 1¢。'),
      L('Before closing a card, move points to another eligible UR account belonging to you or one household member; closure can cause forfeiture, with the grace periods described in the rewards agreement. Travel-partner transfers are irreversible; verify the ratio and award availability first.',
        '关卡前先将积分转到本人或一位同住家庭成员的合格 UR 账户；关户可能失去积分，宽限期按奖励协议。转旅行伙伴不可撤销，先确认比例及奖励库存。',
        '停卡前先將點數轉到本人或一位同住家庭成員的合格 UR 帳戶；停卡可能失去點數，寬限期依獎勵協議。轉旅遊夥伴不可撤銷，先確認比例及獎勵庫存。'),
      L("Limited-time transfer promotions may only show after you log in to Chase; not seeing one on the public pages doesn’t mean there isn’t one.",
        "限时转点活动可能要登录 Chase 才看得到；公开页面上没有不代表没有。",
        "限時轉點活動可能要登入 Chase 才看得到；公開頁面上沒有不代表沒有。"),
    ],
    sources: ['https://www.chase.com/personal/credit-cards/ultimate-rewards', 'https://www.chase.com/sapphirepreferred/rewardsagreement', 'https://www.chase.com/sapphire-cards/personal/preferred', 'https://www.chase.com/personal/credit-cards/education/basics/how-to-transfer-chase-ultimate-rewards-points', 'https://media.chase.com/news/Meet-the-New-Chase-Sapphire-Preferred', 'https://media.chase.com/news/the-most-rewarding-cards-are-here', 'https://media.chase.com/news/chase-expands-ultimate-rewards-with-new-invest-your-points-feature', 'https://www.wyndhamhotels.com/wyndham-rewards/earn/wyndham-rewards-point-transfer', 'https://creditcards.chase.com/ink-business-credit-cards/customers/reward?CELL=6390'],
  },

  mr: {
    name: L('Amex Membership Rewards', 'Amex 积分（MR）', 'Amex 點數（MR）'), unit: 'pt', cpp: 1.6,
    sources: ['https://global.americanexpress.com/rewards/transfer', 'https://global.americanexpress.com/rewards/transfer?partner=5629f189e4b0b3d3bd79cc4f',
      'https://www.americanexpress.com/content/dam/amex/us/rewards/membership-rewards/mr-terms-conditions-november-2026.pdf',
      'https://www.americanexpress.com/content/dam/amex/us/rewards/membership-rewards/mr-updates-final-december-2025-v2.pdf',
      'https://www.americanexpress.com/en-us/credit-cards/credit-intel/transfer-amex-points-to-airline-partners/'],
    redeem: [
      {
        name: L('Transfer to airlines', '转航空公司里程', '轉航空公司哩程'), value: '1.3–2.0¢',
        note: L('Most airline partners are 1:1; Cathay Pacific, Emirates and JetBlue are 5:4, and Aeromexico is 1:1.6. Transfers to U.S. airlines carry an excise-tax offset fee of 0.06¢ per point, up to $99.',
          '多数航空伙伴为 1:1；Cathay Pacific、Emirates、JetBlue 为 5:4，Aeromexico 为 1:1.6。转美国航空公司要付消费税补偿费：每点 0.06¢，最多 $99。',
          '多數航空夥伴為 1:1；Cathay Pacific、Emirates、JetBlue 為 5:4，Aeromexico 為 1:1.6。轉美國航空公司要付消費稅補償費：每點 0.06¢，最多 $99。'),
      },
      {
        name: L('Amex Travel flights', 'Amex Travel 订机票', 'Amex Travel 訂機票'), value: '1–1.5¢',
        note: L('Flights are 1¢ a point. The Business Platinum gives back 35% of the points on business or first class on any airline, or any cabin on your chosen airline (yearly cap): about 1.5¢.',
          '订机票每点 1¢。有 Business Platinum 的话，任何航空公司的商务 / 头等舱、或者自选航空公司的所有舱位，返还 35% 的点（每年有上限），相当于每点约 1.5¢。',
          '訂機票每點 1¢。有 Business Platinum 的話，任何航空公司的商務／頭等艙、或自選航空公司的所有艙等，退還 35% 的點數（每年有上限），等於每點約 1.5¢。'),
      },
      {
        name: L('Cash out with the Schwab Platinum', 'Schwab Platinum 卡换现金', 'Schwab Platinum 卡換現金'), value: '1.1¢',
        note: L('With the Platinum Card for Charles Schwab, points go into a Schwab brokerage account at 1.1¢ each: the best cash option for MR.',
          '持有 Charles Schwab 版的 Platinum 卡，点数能按每点 1.1¢ 存进 Schwab 证券账户，是 MR 换现金最好的办法。',
          '持有 Charles Schwab 版的 Platinum 卡，點數能按每點 1.1¢ 存入 Schwab 證券帳戶，是 MR 換現金最好的方法。'),
      },
      {
        name: L('Transfer to hotels', '转酒店积分', '轉飯店點數'), value: '0.8–1¢',
        note: L('Hilton 1:2, Marriott and Choice 1:1, Leaders Club 4:1. Compare the actual award price and transfer bonus before transferring.',
          'Hilton 为 1:2，Marriott、Choice 为 1:1，Leaders Club 为 4:1。转点前比较实际兑换价格及转点加成。',
          'Hilton 為 1:2，Marriott、Choice 為 1:1，Leaders Club 為 4:1。轉點前比較實際兌換價格及轉點加碼。'),
      },
      {
        name: L('Statement credit, gift cards, Amazon', '抵账单、礼品卡、亚马逊', '折抵帳單、禮物卡、亞馬遜'), value: '0.5–1¢',
        note: L('Statement credits are only 0.6¢ and Amazon about 0.7¢; some gift cards reach 1¢.',
          '抵账单只有 0.6¢，亚马逊大约 0.7¢；部分礼品卡能到 1¢。',
          '折抵帳單只有 0.6¢，亞馬遜大約 0.7¢；部分禮物卡能到 1¢。'),
      },
    ],
    partners: ['Air Canada Aeroplan 1:1', 'Air France-KLM Flying Blue 1:1', 'ANA Mileage Club 1:1', 'Avianca LifeMiles 1:1', 'The British Airways Club 1:1',
      'Aer Lingus AerClub 1:1', 'Iberia Club 1:1', 'Cathay Pacific Asia Miles 5:4', 'Delta SkyMiles 1:1', 'Qantas Frequent Flyer 1:1',
      'Singapore KrisFlyer 1:1', 'Virgin Atlantic Flying Club 1:1', 'Emirates Skywards 5:4', 'JetBlue TrueBlue 5:4', 'Aeromexico Rewards 1:1.6',
      'Hilton Honors 1:2', 'Marriott Bonvoy 1:1', 'Choice Privileges 1:1', 'Qatar Airways Privilege Club 1:1',
      'The Leading Hotels of the World Leaders Club 4:1', 'Fanatics: 1,000 MR = 10 FanCash'],
    pending: [{ on: 'partners', text: L('Amex’s airline overview and transfer page quote different Iberia ratios; confirm the current quote before transferring.',
      'Amex 航空介绍文章与转点页面的 Iberia 比例不一致，转点前请确认当前报价。',
      'Amex 航空介紹文章與轉點頁面的 Iberia 比例不一致，轉點前請確認目前報價。') }],
    tips: [
      L('Transfer options depend on the eligible products linked to the MR account. Checking-only accounts have a limited partner selection; Legacy Card-only accounts cannot transfer. Blue Cash cards earn cash back. Before closing the last linked MR product, check the point-forfeiture terms and any applicable exceptions.',
        '可转伙伴取决于 MR 账户关联的合格产品。仅有关联支票账户时伙伴有限；仅有 Legacy Card 时不能转点。Blue Cash 系列赚返现。关闭最后一个关联的 MR 产品前，先确认积分作废条款及适用例外。',
        '可轉夥伴取決於 MR 帳戶連結的合格產品。僅有連結支票帳戶時夥伴有限；僅有 Legacy Card 時不能轉點。Blue Cash 系列累積現金回饋。關閉最後一個連結的 MR 產品前，先確認點數失效條款及適用例外。'),
      L('Link a loyalty account in your own name or that of an Additional Card Member whose card was issued at least 90 days earlier. Most transfers start at 1,000 points in 1,000-point increments, with partner-specific exceptions. Processing typically takes 48–72 hours and may take longer. Transfers cannot be reversed.',
        '须关联本人，或已发卡至少 90 天的 AU 持卡人名下的伙伴账户。多数转点为 1,000 点起、按 1,000 点递增，个别伙伴例外。通常处理需 48–72 小时，也可能更久；转出不能撤销。',
        '須連結本人，或已發卡至少 90 天的附卡持卡人名下的夥伴帳戶。多數轉點為 1,000 點起、以 1,000 點遞增，個別夥伴例外。通常處理需 48–72 小時，也可能更久；轉出不能撤銷。'),
      L('Transfer bonuses (often 15–40% extra to British Airways, Virgin Atlantic, Hilton…) come and go; if you are not in a hurry, wait for one.',
        '常有转点加成（比如转英航、维珍、希尔顿多给 15%–40%），不急的话等有加成再转。',
        '常有轉點加碼（例如轉英航、維珍、希爾頓多給 15%–40%），不急的話等有加碼再轉。'),
    ],
  },

  ty: {
    name: L('Citi ThankYou Points', 'Citi 积分（TY）', 'Citi 點數（TY）'), unit: 'pt', cpp: 1.5,
    redeem: [
      {
        name: L('Transfer to airlines', '转航空公司里程', '轉航空公司哩程'), value: '1.3–2.0¢',
        note: L('1:1 to American AAdvantage, Turkish Miles&Smiles, Flying Blue, Virgin Atlantic, Avianca LifeMiles, Singapore, Cathay Pacific, Qatar and more. Full ratios need a Strata Premier, Strata Elite or Prestige.',
          '1:1 转美国航空 AAdvantage、土耳其航空 Miles&Smiles、法荷航 Flying Blue、维珍、Avianca LifeMiles、新加坡航空、国泰、卡塔尔航空等；要有 Strata Premier、Strata Elite 或 Prestige 才是完整的比例。',
          '1:1 轉美國航空 AAdvantage、土耳其航空 Miles&Smiles、法荷航 Flying Blue、維珍、Avianca LifeMiles、新加坡航空、國泰、卡達航空等；要有 Strata Premier、Strata Elite 或 Prestige 才是完整的比例。'),
      },
      {
        name: L('Transfer to hotels', '转酒店积分', '轉飯店點數'), value: '0.8–1.2¢',
        note: L('Choice 1:2 and Wyndham 1:1 can work well for budget stays; Accor is 2:1.',
          'Choice 1:2、Wyndham 1:1，订便宜的酒店可能划算；Accor 是 2:1。',
          'Choice 1:2、Wyndham 1:1，訂平價飯店可能划算；Accor 是 2:1。'),
      },
      {
        name: L('Cash back, gift cards, Citi Travel', '换现金、礼品卡、Citi Travel', '換現金、禮物卡、Citi Travel'), value: '1¢',
        note: L('Most other uses are 1¢ a point: statement credit, deposit to a bank account, gift cards, or booking on Citi Travel.',
          '别的用法大多每点 1¢：抵账单、存进银行账户、礼品卡、在 Citi Travel 订旅行。',
          '其他用法大多每點 1¢：折抵帳單、存入銀行帳戶、禮物卡、在 Citi Travel 訂旅遊。'),
      },
      {
        name: L('Amazon Shop with Points', '在亚马逊用积分付款', '在亞馬遜用點數付款'), value: '0.8¢',
        note: L('Less than 1¢ a point; skip it.', '每点不到 1¢，不划算。', '每點不到 1¢，不划算。'),
      },
    ],
    partners: ['American AAdvantage 1:1', 'Turkish Miles&Smiles 1:1', 'Air France-KLM Flying Blue 1:1', 'Virgin Atlantic Flying Club 1:1', 'Avianca LifeMiles 1:1',
      'Singapore KrisFlyer 1:1', 'Cathay Pacific Asia Miles 1:1', 'Qatar Privilege Club 1:1', 'Etihad Guest 1:1', 'EVA Air Infinity MileageLands 1:1',
      'Thai Royal Orchid Plus 1:1', 'Qantas Frequent Flyer 1:1', 'Aeromexico Rewards 1:1', 'JetBlue TrueBlue 1:1', 'Emirates Skywards 5:4',
      'Choice Privileges 1:2', 'Wyndham Rewards 1:1', 'Accor Live Limitless 2:1'],
    tips: [
      L('Double Cash, Custom Cash and Rewards+ points can be combined into a Strata Premier, Strata Elite or Prestige to transfer at full ratios; on their own they only reach a few partners (JetBlue, Wyndham, Choice) at lower ratios.',
        'Double Cash、Custom Cash、Rewards+ 的点合并到 Strata Premier、Strata Elite 或 Prestige 以后才能按完整比例转点；单独的话只能按较低的比例转少数几家（JetBlue、Wyndham、Choice）。',
        'Double Cash、Custom Cash、Rewards+ 的點數合併到 Strata Premier、Strata Elite 或 Prestige 之後才能按完整比例轉點；單獨的話只能按較低的比例轉少數幾家（JetBlue、Wyndham、Choice）。'),
      L('Points move between your own ThankYou accounts for free; before closing a card, combine its points into another one so they are not lost.',
        '自己的几个 TY 账户之间可以免费合并；关卡前先把点合并到别的 TY 卡，免得丢。',
        '自己的幾個 TY 帳戶之間可以免費合併；停卡前先把點數合併到別的 TY 卡，以免消失。'),
    ],
  },

  c1: {
    name: L('Capital One Miles', 'Capital One 里程', 'Capital One 哩程'), unit: 'pt', cpp: 1.5,
    redeem: [
      {
        name: L('Transfer to airlines', '转航空公司里程', '轉航空公司哩程'), value: '1.3–2.0¢',
        note: L('Mostly 1:1: Turkish Miles&Smiles, Aeroplan, Flying Blue, British Airways, Avianca LifeMiles, Virgin Red, Singapore, Cathay Pacific, Qantas, Finnair… (Emirates and EVA 2:1.5, JetBlue 5:3). Needs a miles card such as Venture X, Venture or Spark Miles.',
          '大多 1:1：土耳其航空、加航 Aeroplan、法荷航 Flying Blue、英航、Avianca LifeMiles、维珍（Virgin Red）、新加坡航空、国泰、澳航、芬兰航空……（阿联酋、长荣 2:1.5，JetBlue 5:3）。要有 Venture X、Venture、Spark Miles 这类攒里程的卡。',
          '大多 1:1：土耳其航空、加航 Aeroplan、法荷航 Flying Blue、英航、Avianca LifeMiles、維珍（Virgin Red）、新加坡航空、國泰、澳航、芬蘭航空……（阿聯酋、長榮 2:1.5，JetBlue 5:3）。要有 Venture X、Venture、Spark Miles 這類累積哩程的卡。'),
      },
      {
        name: L('Cover travel purchases (Purchase Eraser)', '抵旅行消费（Purchase Eraser）', '折抵旅遊消費（Purchase Eraser）'), value: '1¢',
        note: L('1¢ a mile against travel charged to the card in the last 90 days (airfare, hotels, car rentals…), wherever you booked it.',
          '每里程 1¢，抵 90 天内这张卡上的旅行消费（机票、酒店、租车……），在哪里订的都行。',
          '每哩 1¢，折抵 90 天內這張卡上的旅遊消費（機票、飯店、租車……），在哪裡訂的都可以。'),
      },
      {
        name: L('Capital One Travel', 'Capital One Travel 订旅行', 'Capital One Travel 訂旅遊'), value: '1¢',
        note: L('1¢ a mile; worth it when the portal price beats booking direct, or to use the Venture X travel credit.',
          '每里程 1¢；网站价格比官网便宜、或者要用 Venture X 的旅行额度时用。',
          '每哩 1¢；網站價格比官網便宜、或要用 Venture X 的旅遊額度時用。'),
      },
      {
        name: L('Gift cards', '礼品卡', '禮物卡'), value: '≤1¢',
        note: L('Some gift cards are 1¢ a mile; many are less.', '部分礼品卡每里程 1¢，很多更低。', '部分禮物卡每哩 1¢，很多更低。'),
      },
      {
        name: L('Cash back', '换现金', '換現金'), value: '0.5¢',
        note: L('Only 0.5¢ a mile: the worst option.', '每里程只有 0.5¢，最不划算。', '每哩只有 0.5¢，最不划算。'),
      },
    ],
    partners: ['Turkish Miles&Smiles 1:1', 'Air Canada Aeroplan 1:1', 'Air France-KLM Flying Blue 1:1', 'British Airways Executive Club 1:1', 'Avianca LifeMiles 1:1',
      'Virgin Red 1:1', 'Singapore KrisFlyer 1:1', 'Cathay Pacific Asia Miles 1:1', 'Qantas Frequent Flyer 1:1', 'Finnair Plus 1:1', 'TAP Miles&Go 1:1',
      'Etihad Guest 1:1', 'Aeromexico Rewards 1:1', 'Emirates Skywards 2:1.5', 'EVA Air Infinity MileageLands 2:1.5', 'JetBlue TrueBlue 5:3',
      'Wyndham Rewards 1:1', 'Choice Privileges 1:1', 'Accor Live Limitless 2:1'],
    tips: [
      L('Cash back from Savor and Quicksilver can be moved into a Venture, Venture X or Spark Miles account at 1¢ = 1 mile and then transferred (details per Capital One).',
        'Savor、Quicksilver 的返现可以按 1¢ = 1 里程换到 Venture、Venture X 或 Spark Miles 账户里再转点（细节以 Capital One 为准）。',
        'Savor、Quicksilver 的現金回饋可以按 1¢ = 1 哩換到 Venture、Venture X 或 Spark Miles 帳戶裡再轉點（細節以 Capital One 為準）。'),
      L("Miles can be shared with other Capital One cardholders. Most partner transfers arrive quickly but can't be reversed.",
        '里程可以转给别的 Capital One 持卡人。转航空、酒店大多很快到账，但退不回来。',
        '哩程可以轉給其他 Capital One 持卡人。轉航空、飯店大多很快入帳，但退不回來。'),
    ],
  },

  hilton: {
    name: L('Hilton Honors points', '希尔顿积分', '希爾頓點數'), unit: 'pt', cpp: 0.5,
    redeem: [
      {
        name: L('Standard and premium room reward nights', '用积分订标准房或高级房', '用點數訂標準房或高級房'), value: '0.4–0.7¢',
        note: L('Standard and premium rooms can be booked with all points, without resort fees; prices vary by hotel, demand and room rate (from 5,000 to well over 100,000 points a night). Silver and above members receive every 5th night free on a consecutive all-points Standard Room Reward stay at the same property, up to 4 free nights per 20-night stay; Points & Money does not qualify.',
          '标准房或高级房均可全积分预订，免度假村费；点数随酒店、需求和房价浮动（每晚从 5,000 点到十几万点）。银卡及以上会员在同一家酒店连续住全积分标准房，每第五晚免费，每次最多 20 晚中的 4 晚；积分加现金不适用。',
          '標準房或高級房均可全點數訂房，免度假村費；點數隨飯店、需求和房價浮動（每晚從 5,000 點到十幾萬點）。銀卡及以上會員在同一家飯店連續住全點數標準房，每第五晚免費，每次最多 20 晚中的 4 晚；點數加現金不適用。'),
      },
      {
        name: L('Points & Money', '积分 + 现金（Points & Money）', '點數＋現金（Points & Money）'), value: VARIES,
        note: L('Pay part in points and the rest in cash when you are short; compare with the all-points and all-cash prices first.',
          '积分不够时一部分用积分、其余付现金；先和纯积分、纯现金的价格比一比。',
          '點數不夠時一部分用點數、其餘付現金；先和全點數、全現金的價格比一比。'),
      },
      {
        name: L('Amazon and other shopping', '亚马逊等购物', '亞馬遜等購物'), value: '0.2¢',
        note: L('Link your Hilton Honors and Amazon accounts: 500 Hilton points = $1 on eligible Amazon.com purchases. Compare with using points for stays.', '须关联 Hilton Honors 和 Amazon 账户，合格的 Amazon.com 消费每 500 点抵 $1；先和用积分订房比较。', '須連結 Hilton Honors 和 Amazon 帳戶，合格的 Amazon.com 消費每 500 點折抵 $1；先和用點數訂房比較。'),
      },
      {
        name: L('Convert to airline miles', '换航空里程', '換航空哩程'), value: VARIES,
        note: L('Partner-specific exchange rates; check the selected partner and quote. Both accounts must have the same legal name; exchanges cannot be reversed. The program terms say to allow at least 60 days for posting.', '各伙伴比例不同，转换前查看所选伙伴报价；两边账户的法定姓名必须相同，转换不可撤销。计划条款要求预留至少 60 天到账。', '各夥伴比例不同，轉換前查看所選夥伴報價；兩邊帳戶的法定姓名必須相同，轉換不可撤銷。計畫條款要求預留至少 60 天入帳。'),
      },
      { name: L("Hilton Honors Experiences", "Hilton Honors Experiences 活动", "Hilton Honors Experiences 活動"), value: VARIES,
        note: L("Redeem points for listed experiences; availability and pricing vary.", "用积分兑换官网列出的体验活动，名额及点数按活动而定。", "用點數兌換官網列出的體驗活動，名額及點數依活動而定。") },
      { name: L("Lyft rides", "Lyft 乘车", "Lyft 搭車"), value: VARIES,
        note: L("Use the Hilton/Lyft redemption channel; terms and quoted rates apply.", "通过 Hilton／Lyft 的兑换渠道使用，按实际报价及条款。", "透過 Hilton／Lyft 的兌換管道使用，依實際報價及條款。") },
      { name: L("Rental cars", "租车", "租車"), value: VARIES,
        note: L("Redeem through Hilton partners Alamo, National and Enterprise; compare the quoted cash and points prices.", "可通过 Hilton 合作的 Alamo、National、Enterprise 兑换租车，比较实际现金及积分报价。", "可透過 Hilton 合作的 Alamo、National、Enterprise 兌換租車，比較實際現金及點數報價。") },
      { name: L("Pay with Points at digital checkout", "数字退房时用积分抵账单", "數位退房時用點數折抵帳單"), value: VARIES,
        note: L("Eligible Silver and above members at participating U.S. properties only, through Hilton app digital checkout; subject to the quoted minimum and rate.", "限银卡及以上会员、参与活动的美国酒店，通过 Hilton App 数字退房使用；最低点数及比例按当时显示。", "限銀卡及以上會員、參與活動的美國飯店，透過 Hilton App 數位退房使用；最低點數及比例依當時顯示。") },
      { name: L('Donate Points', '捐赠积分', '捐贈點數'), value: VARIES,
        note: L('Use the Hilton charity channel to redeem points for a cash donation to a selected charity; check the quoted terms.', '通过 Hilton 慈善渠道，把积分兑换成给所选慈善机构的现金捐款，按渠道显示的条款。', '透過 Hilton 慈善管道，把點數兌換成給所選慈善機構的現金捐款，依管道顯示的條款。') },
      { name: L('Hilton Honors Event Credits', 'Hilton Honors 会议活动抵用券', 'Hilton Honors 會議活動抵用券'), value: '0.2¢',
        note: L('Redeem 25,000 / 50,000 / 75,000 / 125,000 / 250,000 points for $50 / $100 / $150 / $250 / $500 Event Credits by calling Hilton. Vouchers expire one year after issuance; unused value is forfeited.', '致电 Hilton，每 25,000／50,000／75,000／125,000／250,000 点分别兑换 $50／$100／$150／$250／$500 活动抵用券；签发后一年到期，未用余额作废。', '致電 Hilton，每 25,000／50,000／75,000／125,000／250,000 點分別兌換 $50／$100／$150／$250／$500 活動抵用券；簽發後一年到期，未用餘額作廢。') },
    ],
    expiry: L('Points are subject to forfeiture after 24 consecutive months without eligible activity. Qualifying stays, earning through Hilton or partners (including eligible Hilton Amex purchases), buying points, or donating through the Hilton Honors Giving Back Program can keep the balance active; not every card transaction qualifies.',
      '连续 24 个月没有合格活动，积分可能被清零；合格住宿、通过 Hilton 或伙伴攒点（含希尔顿 Amex 的合格消费）、买点，或通过 Hilton Honors Giving Back Program 捐点可保持活跃，不是所有刷卡交易都算。',
      '連續 24 個月沒有合格活動，點數可能被清零；合格住宿、透過 Hilton 或夥伴累積點數（含希爾頓 Amex 的合格消費）、買點，或透過 Hilton Honors Giving Back Program 捐點可保持活躍，不是所有刷卡交易都算。'),
    // 待确认：会影响现在怎么用的缺口，卡片页「怎么花点」里写在那一项旁边
    pending: [
      { on: 'redeem:0', text: L("the highest points price per night",
        "每晚最多要多少积分",
        "每晚最多要多少點數") },
    ],
    tips: [
      L('Pooling points with family and friends is free.', '可以免费和亲友合并积分（Points Pooling）。', '可以免費和親友合併點數（Points Pooling）。'),
      L('Eligible U.S. Amex MR accounts transfer 1,000 points into 2,000 Hilton Honors points. The public quote requires 1,000-point increments, from 1,000 to 3,000,000 MR points, and estimates 24 hours. Eligibility and any promotional bonus depend on the current account offer; transfers cannot be reversed.',
        '合格美国 Amex MR 账户每 1,000 点可转入 2,000 Hilton Honors 积分。公开报价为最低 1,000、最高 3,000,000 MR 点，按 1,000 点递增，预计 24 小时到账。资格及转点加成以当前账户报价为准；转出不可撤销。',
        '合格美國 Amex MR 帳戶每 1,000 點可轉入 2,000 Hilton Honors 點數。公開報價為最低 1,000、最高 3,000,000 MR 點，以 1,000 點遞增，預計 24 小時入帳。資格及轉點加碼依目前帳戶報價；轉出不能撤銷。'),
    ],
    sources: ['https://www.hilton.com/en/hilton-honors/terms/', 'https://www.hilton.com/en/hilton-honors/support-faq/', 'https://www.hilton.com/en/hilton-honors/points/', 'https://www.hilton.com/en/p/hilton-honors/partners/', 'https://global.americanexpress.com/rewards/transfer?partner=5629f189e4b0b3d3bd79cc4f'],
  },

  marriott: {
    name: L('Marriott Bonvoy points', '万豪积分', '萬豪點數'), unit: 'pt', cpp: 0.8,
    sources: ['https://www.marriott.com/loyalty/redeem/free-night-award-redemption.mi', 'https://www.marriott.com/loyalty/redeem/travel/points-to-miles.mi', 'https://www.marriott.com/loyalty/terms/default.mi', 'https://travel-partner.marriott.com/united/en-us',
      'https://global.americanexpress.com/rewards/transfer', 'https://www.americanexpress.com/content/dam/amex/us/rewards/membership-rewards/mr-terms-conditions-november-2026.pdf'],
    redeem: [
      {
        name: L('Award nights', '用积分订房', '用點數訂房'), value: '0.6–1.0¢',
        note: L('For five consecutive standard-room award nights under one reservation, the lowest-points night is free. Free Night Awards, Cash + Points and premium rooms do not qualify.',
          '同一预订用积分连住五晚标准房，免去所需积分最少的一晚；房券、积分加现金及高级房不适用。',
          '同一筆訂房用點數連住五晚標準房，免去所需點數最少的一晚；住宿券、點數加現金及高級房不適用。'),
      },
      {
        name: L('Top off Free Night Awards', '用积分补房券差价', '用點數補住宿券差額'), value: '0.6–1.0¢',
        note: L('Eligible Free Night Awards can be topped off with up to 25,000 points; standard rooms only, and resort fees may apply.',
          '合格房券最多可补 25,000 点，仅限标准房，可能另收度假费。',
          '合格住宿券最多可補 25,000 點，僅限標準房，可能另收度假村費。'),
      },
      {
        name: L('Cash + Points', '积分 + 现金（Cash + Points）', '點數＋現金（Cash + Points）'), value: VARIES,
        note: L('Participating properties may offer standard rooms at a variable cash-and-points price. The cash portion earns no points or miles; taxes and fees may be extra. Stay for 5, Pay for 4 does not apply. Homes & Villas has separate rules.',
          '参与酒店可按浮动的现金加积分价格提供标准房；现金部分不赚积分或里程，可能另收税费。不适用住五付四；Homes & Villas 另有规则。',
          '參與飯店可依浮動的現金加點數價格提供標準房；現金部分不累積點數或哩程，可能另收稅費。不適用住五付四；Homes & Villas 另有規則。'),
      },
      {
        name: L('Transfer to airlines', '转航空里程', '轉航空哩程'), value: '0.4–0.6¢',
        note: L('Most partners are 3:1, with 5,000 bonus miles per 60,000 points in one transaction; American, Avianca and Delta do not receive that bonus. United is 3:1 with a 10,000-mile bonus per 60,000 points. Air New Zealand Koru is 200:1 with a 75-mile bonus per 60,000 points. Names generally must match; allow up to one week, and transfers cannot be reversed.',
          '多数伙伴为 3:1，单笔每转 60,000 点另送 5,000 里程；American、Avianca、Delta 不享此加赠。United 为 3:1，单笔每 60,000 点加赠 10,000 里程。Air New Zealand Koru 为 200:1，每 60,000 点加赠 75 里程。通常须同名，到账多在一周内，转出不可撤销。',
          '多數夥伴為 3:1，單筆每轉 60,000 點另贈 5,000 哩；American、Avianca、Delta 不享此加贈。United 為 3:1，單筆每 60,000 點加贈 10,000 哩。Air New Zealand Koru 為 200:1，每 60,000 點加贈 75 哩。通常須同名，入帳多在一週內，轉出不可撤銷。'),
      },
      {
        name: L('Gift cards, Moments, shopping', '礼品卡、Moments 活动、购物', '禮物卡、Moments 活動、購物'), value: VARIES,
        note: L('Moments experiences may use a fixed price or auction; merchandise and Marriott GiftCards have offer-specific point prices. There is no single guaranteed cash value. GiftCards cannot pay a deposit or secure a reservation; Boutiques ships only within the contiguous U.S.',
          'Moments 体验按定价或竞拍兑换，商品及 Marriott GiftCards 依各项报价扣点，没有统一保证现金价值。GiftCards 不能付订金或担保预订；Boutiques 仅寄送美国本土相连 48 州。',
          'Moments 體驗依定價或競標兌換，商品及 Marriott GiftCards 依各項報價扣點，沒有統一保證現金價值。GiftCards 不能付訂金或擔保訂房；Boutiques 僅寄送美國本土相連 48 州。'),
      },
    ],
    partners: ['United MileagePlus 3:1', 'American AAdvantage 3:1', 'Delta SkyMiles 3:1', 'Southwest Rapid Rewards 3:1', 'Atmos Rewards 3:1',
      'Air Canada Aeroplan 3:1', 'Air France-KLM Flying Blue 3:1', 'The British Airways Club 3:1', 'Emirates Skywards 3:1', 'Singapore KrisFlyer 3:1',
      'Avianca LifeMiles 3:1', 'Turkish Miles&Smiles 3:1', 'Qatar Privilege Club 3:1', 'Japan Airlines Mileage Bank 3:1', 'Virgin Atlantic Flying Club 3:1',
      'AEGEAN Miles+Bonus 3:1', 'Aer Lingus AerClub 3:1', 'Aeromexico Rewards 3:1', 'Air China PhoenixMiles 3:1', 'Air New Zealand Koru 200:1',
      'ANA Mileage Club 3:1', 'Cathay Pacific Cathay 3:1', 'China Southern Sky Pearl Club 3:1', 'Copa ConnectMiles 3:1', 'Ethiopian ShebaMiles 3:1',
      'Etihad Guest 3:1', 'FRONTIER Miles 3:1', 'Hainan Fortune Wings Club 3:1', 'Iberia Plus 3:1', 'LATAM Airlines LATAM Pass 3:1',
      'LATAM Pass Brazil 3:1', 'Qantas Frequent Flyer 3:1', 'Saudia Alfursan 3:1', 'TAP Miles&Go 3:1', 'Thai Royal Orchid Plus 3:1',
      'Virgin Australia Velocity 3:1', 'Vueling Club 3:1'],
    expiry: L('Eligible earning, redemption, point purchases or designated partner conversions at least every 24 months keep points active. Member-to-member gifts and transfers do not count. Lifetime Elite points currently do not expire; five years of inactivity may deactivate the account.',
      '每 24 个月至少一次合格赚取、兑换、购点或指定伙伴转换可保持积分有效；会员间赠送或转点不算。Lifetime Elite 积分目前不过期；连续五年无活动可能停用账户。',
      '每 24 個月至少一次合格累積、兌換、購點或指定夥伴轉換可維持點數有效；會員間贈送或轉點不算。Lifetime Elite 點數目前不過期；連續五年無活動可能停用帳戶。'),
    tips: [
      L('Eligible Chase UR, Bilt and U.S. Amex MR accounts transfer to Marriott 1:1; minimums and eligibility differ. Amex requires a linked loyalty account in your name or that of an Additional Card Member whose card was issued at least 90 days earlier. Transfers cannot be reversed; Amex typically processes them in 48–72 hours, but posting may take longer.',
        '合格 Chase UR、Bilt、美国 Amex MR 账户转 Marriott 为 1:1，门槛与资格各异。Amex 须关联本人，或已发卡至少 90 天的 AU 持卡人名下的伙伴账户。转出不能撤销；Amex 通常处理需 48–72 小时，实际到账可能更久。',
        '合格 Chase UR、Bilt、美國 Amex MR 帳戶轉 Marriott 為 1:1，門檻與資格各異。Amex 須連結本人，或已發卡至少 90 天的附卡持卡人名下的夥伴帳戶。轉出不能撤銷；Amex 通常處理需 48–72 小時，實際入帳可能更久。'),
    ],
  },

  ihg: {
    name: L('IHG One Rewards points', 'IHG 积分', 'IHG 點數'), unit: 'pt', cpp: 0.5,
    sources: ['https://www.ihg.com/content/us/en/customer-care/member-tc',
      'https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/one-rewards',
      'https://www.ihg.com/onerewards/content/us/en/earn-rewards/partnerrewards',
      'https://www.ihg.com/onerewards/content/us/en/earn-rewards/miles/deltaairlines',
      'https://www.ihg.com/onerewards/content/us/en/earn-rewards/miles/americanairlines', 'https://www.ihg.com/onerewards/content/us/en/earn-rewards/miles/alaskaairlines', 'https://www.ihg.com/onerewards/content/us/en/earn-rewards/miles/unitedairlines', 'https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier'],
    redeem: [
      {
        name: L('Reward nights', '用积分订房', '用點數訂房'), value: '0.5–0.8¢',
        note: L('Dynamic point prices. Eligible Chase IHG cards may offer every fourth night free on one consecutive standard-room points reservation at the same property; paid stays and Points + Cash are excluded. Eligibility varies by product. The IHG One Rewards Credit Card requires $5,000 annual spend from 2027, valid for the qualifying year and the next.',
          '积分价浮动。合格 Chase IHG 卡可享同一酒店、同一预订连续标准房积分住宿每第四晚免费，付费或积分加现金住宿不适用。资格依产品区分；IHG One Rewards Credit Card 从 2027 年起须每年消费满 $5,000，资格有效至达标翌年年底。',
          '點數價浮動。合格 Chase IHG 卡可享同一飯店、同一筆訂房連續標準房點數住宿每第四晚免費，付費或點數加現金住宿不適用。資格依產品區分；IHG One Rewards Credit Card 自 2027 年起須每年消費滿 $5,000，資格有效至達標翌年年底。'),
      },
      {
        name: L('Top off the anniversary free night', '用积分补周年房券差价', '用點數補週年住宿券差額'), value: '0.5–0.8¢',
        note: L('Current Premier terms allow points to supplement a 50,000-point anniversary free night. The stay must finish within 12 months of issuance; incidentals and mandatory resort fees remain payable. Existing certificates retain the cap and expiry shown when issued.', '当前 Premier 条款允许给 50,000 点周年房券补积分，住宿须在签发后 12 个月内完成；杂费及强制度假费另付。已签发房券按原有上限和有效期。', '目前 Premier 條款允許為 50,000 點週年住宿券補點數，住宿須在簽發後 12 個月內完成；雜費及強制度假村費另付。已簽發住宿券依原有上限和有效期限。'),
      },
      {
        name: L('Points + Cash', '积分 + 现金', '點數＋現金'), value: VARIES,
        note: L('The cash portion purchases additional points and is non-refundable. Eligible cancellations return those purchased points to your account, rather than refunding the cash.', '现金部分用于购买额外积分，不退现金；符合取消条款时，购买的积分退回积分账户。', '現金部分用於購買額外點數，不退現金；符合取消條款時，購買的點數退回點數帳戶。'),
      },
      {
        name: L('Convert to airline miles', '换航空里程', '換航空哩程'), value: '0.2–0.3¢',
        note: L('American AAdvantage, Delta SkyMiles and United MileagePlus each accept 10,000 IHG points for 2,000 miles; Atmos Rewards accepts 10,000 for 2,000 points. Request conversion through IHG Customer Care; allow up to six weeks. Other partner ratios must be checked individually; this is not a universal rate.',
          'American AAdvantage、Delta SkyMiles、United MileagePlus 各为 10,000 IHG 点兑 2,000 里程，Atmos Rewards 为 10,000 兑 2,000 点；须联系 IHG 客服办理，最多等六周。其他伙伴须逐家查比例，不套用统一兑换率。',
          'American AAdvantage、Delta SkyMiles、United MileagePlus 各為 10,000 IHG 點兌 2,000 哩，Atmos Rewards 為 10,000 兌 2,000 點；須聯絡 IHG 客服辦理，最多等六週。其他夥伴須逐家查比例，不套用統一兌換率。'),
      },
    ],
    expiry: L('Club members must post an eligible earn or redemption every 12 months. Points do not expire while any Elite status is maintained, including Silver and Gold. Using an annual credit-card free night does not extend point validity.',
      'Club 普通会员每 12 个月须有一次合格积分赚取或兑换入账；保持任何 Elite 会籍（包括 Silver、Gold）期间积分不过期。使用联名卡年度房券不延长积分有效期。',
      'Club 一般會員每 12 個月須有一次合格點數累積或兌換入帳；維持任何 Elite 會籍（包括 Silver、Gold）期間點數不過期。使用聯名卡年度住宿券不延長點數效期。'),
    tips: [
      L("IHG often sells points for about 0.5¢ each, so don't value the points you earn much higher than that.",
        'IHG 常打折卖积分（每点大约 0.5¢），自己攒的积分不要估得比这高太多。',
        'IHG 常打折賣點數（每點大約 0.5¢），自己累積的點數不要估得比這高太多。'),
    ],
  },

  hyatt: {
    name: L('World of Hyatt points', '凯悦积分', '凱悅點數'), unit: 'pt', cpp: 1.7,
    redeem: [
      {
        name: L('Free nights (award chart)', '用积分订房（按奖励表）', '用點數訂房（按獎勵表）'), value: '1.5–2.5¢',
        note: L('Hyatt still uses an award chart: categories 1–8 with off-peak, standard and peak prices (about 3,500–45,000 points a night). Expensive hotels and busy dates give the most.',
          '凯悦还按奖励表收积分：类别 1–8，分淡季、平季、旺季（每晚大约 3,500–45,000 点）。房价贵的酒店、热门日子最划算。',
          '凱悅還是按獎勵表收點數：類別 1–8，分淡季、平季、旺季（每晚大約 3,500–45,000 點）。房價貴的飯店、熱門日子最划算。'),
      },
      {
        name: L('All-inclusive resorts', '全包度假村', '全包式度假村'), value: '1.5–2.5¢',
        note: L('At Inclusive Collection resorts the points price includes meals and drinks, which is often excellent value.',
          'Inclusive Collection 的全包度假村，积分价包含吃喝，常常很划算。',
          'Inclusive Collection 的全包式度假村，點數價包含餐飲，常常很划算。'),
      },
      {
        name: L('Points + Cash', '积分 + 现金', '點數＋現金'), value: L('About the same as award nights', '和纯积分订房差不多', '和全點數訂房差不多'),
        note: L('Standard rooms can be booked for half the points plus part of the cash rate; useful when you are short.',
          '标准房可以用一半积分加一部分房费订；积分不够时用。',
          '標準房可以用一半點數加一部分房價訂；點數不夠時用。'),
      },
      {
        name: L('Suite upgrades', '升级套房', '升級套房'), value: VARIES,
        note: L('Many hotels let you upgrade a paid or award stay to a standard suite with points, priced per night.',
          '很多酒店能用积分把付费或积分订的房升级成标准套房，按晚收点。',
          '很多飯店能用點數把付費或點數訂的房升級成標準套房，按晚收點數。'),
      },
      {
        name: L('Convert to airline miles', '换航空里程', '換航空哩程'), value: '≈0.5¢',
        note: L('Generally 5:2 (5,000 points → 2,000 miles): rarely worth it.', '一般 5:2（5,000 点换 2,000 里程），很少划算。', '通常 5:2（5,000 點換 2,000 哩），很少划算。'),
      },
    ],
    expiry: L('Points expire after 24 months with no activity.', '24 个月没有活动积分会过期。', '24 個月沒有活動點數會過期。'),
    tips: [
      L('Bilt transfers to Hyatt 1:1. Chase ratios depend on the card: Preferred, Ink Preferred, Ink Plus and Corporate Flex use 4:3 from October 1, 2026; other cards require confirmation. Transfers are irreversible and arrival is not guaranteed to be instant.', 'Bilt 转凯悦为 1:1。Chase 按卡区分：Preferred、Ink Preferred、Ink Plus、Corporate Flex 自 2026-10-01 起为 4:3，其他卡须确认；转出不可撤销，不保证即时到账。', 'Bilt 轉凱悅為 1:1。Chase 依卡片區分：Preferred、Ink Preferred、Ink Plus、Corporate Flex 自 2026-10-01 起為 4:3，其他卡片須確認；轉出不可撤銷，不保證即時入帳。'),
      L('Hotel categories are reshuffled once a year and the chart itself can change: check hyatt.com.',
        '酒店的类别每年调整一次，奖励表本身也可能改，以 hyatt.com 为准。',
        '飯店的類別每年調整一次，獎勵表本身也可能改，以 hyatt.com 為準。'),
    ],
  },

  united: {
    name: L('United MileagePlus miles', '美联航里程', '聯合航空哩程'), unit: 'pt', cpp: 1.2,
    redeem: [
      {
        name: L('Star Alliance partner awards', '星空联盟伙伴的里程票', '星空聯盟夥伴的兌換機票'), value: '1.3–2.0¢',
        note: L("Partner flights (ANA, Lufthansa, Swiss, Air Canada…) are priced more predictably than United's own and carry no fuel surcharges.",
          '星空联盟伙伴（全日空、汉莎、瑞士航空、加航……）的价格比 United 自己的稳定，也不收燃油附加费。',
          '星空聯盟夥伴（全日空、漢莎、瑞士航空、加航……）的價格比 United 自己的穩定，也不收燃油附加費。'),
      },
      {
        name: L('United flights', 'United 自己的航班', 'United 自己的航班'), value: '1.0–1.5¢',
        note: L('Prices move with demand; saver economy can be a good deal, and most United cardholders see extra saver seats.',
          '价格随行情浮动；低价经济舱很划算，大部分 United 联名卡的持卡人能看到更多低价位。',
          '價格隨行情浮動；低價經濟艙很划算，大部分 United 聯名卡的持卡人能看到更多低價位。'),
      },
      {
        name: L('Excursionist Perk', 'Excursionist Perk（多段票送一段）', 'Excursionist Perk（多段票送一段）'), value: L('A free one-way', '白送一段单程', '白送一段單程'),
        note: L('On multi-city awards, one one-way flight within a single region can be free (rules apply).',
          '多段里程票里，同一个区域内的一段单程可以免费（有条件）。',
          '多段兌換機票裡，同一個區域內的一段單程可以免費（有條件）。'),
      },
      {
        name: L('Miles + Money and upgrades', '里程 + 现金、升舱', '哩程＋現金、升等'), value: '≈1¢',
        note: L('Using miles to cut the cash fare is worth about 1¢ each; upgrade awards also need a cash co-pay.',
          '用里程抵票钱每里程大约 1¢；用里程升舱还要另付钱。',
          '用哩程折抵票價每哩大約 1¢；用哩程升等還要另外付錢。'),
      },
      { name: L('Hotels, cars, gift cards', '订酒店、租车、礼品卡', '訂飯店、租車、禮物卡'), value: '<1¢', note: UNDER_1C },
    ],
    expiry: L("Miles don't expire.", '里程不会过期。', '哩程不會過期。'),
    tips: [
      L('Chase Ultimate Rewards and Bilt transfer in 1:1 if you are a little short.', '差一点时可以从 Chase UR、Bilt 1:1 转进来。', '差一點時可以從 Chase UR、Bilt 1:1 轉進來。'),
    ],
  },

  southwest: {
    name: L('Southwest Rapid Rewards points', '西南航空积分', '西南航空點數'), unit: 'pt', cpp: 1.3,
    redeem: [
      {
        name: L('Southwest flights', 'Southwest 机票', 'Southwest 機票'), value: '1.2–1.5¢',
        note: L('Points prices follow the cash fare, so the value is steady (the cheapest fares give the most); taxes are just $5.60 each way.',
          '积分价格跟着现金票价走，每点价值比较稳定（最便宜的票价最划算）；只另付每段 $5.60 的税。',
          '點數價格跟著現金票價走，每點價值比較穩定（最便宜的票價最划算）；只另付每段 $5.60 的稅。'),
      },
      {
        name: L('Companion Pass', 'Companion Pass（同伴免费坐）', 'Companion Pass（同行者免費搭）'), value: L('Up to double', '最多相当于翻倍', '最多相當於翻倍'),
        note: L('Earn the qualifying points in a calendar year (135,000 in 2025; card spending and bonuses count) or fly 100 one-ways, and a companion flies with you for taxes only for the rest of that year and all of the next.',
          '一个自然年攒够门槛的积分（2025 年是 135,000，刷卡和开卡奖励都算）或者飞 100 段，当年剩下的时间加下一整年，同伴只付税就能跟你坐。',
          '一個日曆年累積到門檻的點數（2025 年是 135,000，刷卡和首刷禮都算）或飛 100 段，當年剩下的時間加下一整年，同行者只付稅就能跟你搭。'),
      },
      {
        name: L('Hotels, cars, gift cards', '订酒店、租车、礼品卡', '訂飯店、租車、禮物卡'), value: '<1¢',
        note: L('Well under 1¢ a point: book flights instead.', '每点远不到 1¢，还是订机票吧。', '每點遠不到 1¢，還是訂機票吧。'),
      },
    ],
    expiry: L("Points don't expire.", '积分不会过期。', '點數不會過期。'),
    tips: [
      L("Chase Ultimate Rewards transfer in 1:1, but transferred points don't count toward the Companion Pass.",
        'Chase UR 能 1:1 转进来，但转来的点不算 Companion Pass。',
        'Chase UR 能 1:1 轉進來，但轉來的點數不算 Companion Pass。'),
      L('Southwest added bag fees, assigned seats and new fare types in 2025–2026, so check current rules (Southwest cardholders get a free first checked bag).',
        '2025–2026 年 Southwest 开始收行李费、改成指定座位、加了新票种，以官网为准（联名卡持卡人第一件托运行李免费）。',
        '2025–2026 年 Southwest 開始收行李費、改成指定座位、加了新票種，以官網為準（聯名卡持卡人第一件託運行李免費）。'),
    ],
  },

  delta: {
    name: L('Delta SkyMiles', '达美里程', '達美哩程'), unit: 'pt', cpp: 1.1,
    redeem: [
      {
        name: L('Delta flights', '达美自己的航班', '達美自己的航班'), value: '1.0–1.5¢',
        note: L('Prices move with demand, so watch for award sales. Delta Gold, Platinum and Reserve cardholders get 15% off award flights on Delta (TakeOff 15).',
          '价格随行情浮动，留意里程票促销。持有达美 Gold、Platinum、Reserve 联名卡，订达美航班的里程票打 85 折（TakeOff 15）。',
          '價格隨行情浮動，留意兌換機票促銷。持有達美 Gold、Platinum、Reserve 聯名卡，訂達美航班的兌換機票打 85 折（TakeOff 15）。'),
      },
      {
        name: L('Partner awards', '伙伴航空的里程票', '夥伴航空的兌換機票'), value: '1.0–1.8¢',
        note: L('Air France, KLM, Virgin Atlantic, Korean Air and other partners can be good value; surcharges vary.',
          '法航、荷航、维珍、大韩航空等伙伴有时很划算，附加费不一定。',
          '法航、荷航、維珍、大韓航空等夥伴有時很划算，附加費不一定。'),
      },
      {
        name: L('Pay with Miles', '用里程抵票钱（Pay with Miles）', '用哩程折抵票價（Pay with Miles）'), value: '1¢',
        note: L('A fixed 1¢ a mile toward Delta tickets: a floor for leftover miles.', '每里程固定 1¢ 抵达美机票，零散里程的保底用法。', '每哩固定 1¢ 折抵達美機票，零散哩程的保底用法。'),
      },
      { name: L('Upgrades and other uses', '升舱和别的用法', '升等和其他用法'), value: '<1¢', note: UNDER_1C },
    ],
    expiry: L("Miles don't expire.", '里程不会过期。', '哩程不會過期。'),
    tips: [
      L('Amex Membership Rewards transfer in 1:1 (plus a small excise-tax fee).', 'Amex MR 能 1:1 转进来（要付一点消费税）。', 'Amex MR 能 1:1 轉進來（要付一點消費稅）。'),
    ],
  },

  aa: {
    name: L('American Airlines AAdvantage miles', '美国航空里程', '美國航空哩程'), unit: 'pt', cpp: 1.4,
    redeem: [
      {
        name: L('oneworld partner awards', '寰宇一家伙伴的里程票', '寰宇一家夥伴的兌換機票'), value: '1.5–2.5¢',
        note: L('Partner flights (Japan Airlines, Qatar, Cathay Pacific, British Airways, Iberia, Alaska…) use a fixed award chart, so business class can be excellent value.',
          '伙伴航空（日航、卡塔尔、国泰、英航、伊比利亚、阿拉斯加……）按固定的奖励表收里程，商务舱常常很划算。',
          '夥伴航空（日航、卡達、國泰、英航、伊比利亞、阿拉斯加……）按固定的獎勵表收哩程，商務艙常常很划算。'),
      },
      {
        name: L('American Airlines flights', '美国航空自己的航班', '美國航空自己的航班'), value: '1.0–1.5¢',
        note: L('Prices move with demand: sometimes very cheap (MileSAAver), sometimes not.', '价格随行情浮动：有时很便宜（MileSAAver），有时很贵。', '價格隨行情浮動：有時很便宜（MileSAAver），有時很貴。'),
      },
      {
        name: L('Upgrades', '升舱', '升等'), value: VARIES,
        note: L("Mileage upgrades need a cash co-pay and aren't available on the cheapest fares.", '用里程升舱要另付钱，最便宜的票价不能升。', '用哩程升等要另外付錢，最便宜的票價不能升。'),
      },
      { name: L('Hotels, cars, gift cards', '订酒店、租车、礼品卡', '訂飯店、租車、禮物卡'), value: '<1¢', note: UNDER_1C },
    ],
    expiry: L('Miles expire after 24 months with no activity; any earning, including card purchases, resets the clock.',
      '24 个月没有活动里程会过期；刷联名卡等任何攒里程都算活动。',
      '24 個月沒有活動哩程會過期；刷聯名卡等任何累積哩程都算活動。'),
    tips: [
      L('Miles from AAdvantage card spending also count as Loyalty Points toward elite status. Citi ThankYou (with a Strata Premier, Strata Elite or Prestige) transfers in 1:1.',
        '刷联名卡攒的里程也算 Loyalty Points（升会籍用）。Citi TY（有 Strata Premier、Strata Elite 或 Prestige）能 1:1 转进来。',
        '刷聯名卡累積的哩程也算 Loyalty Points（用來升級會籍）。Citi TY（有 Strata Premier、Strata Elite 或 Prestige）能 1:1 轉進來。'),
    ],
  },

  aeroplan: {
    name: L('Air Canada Aeroplan points', '加航 Aeroplan 积分', '加航 Aeroplan 點數'), unit: 'pt', cpp: 1.4,
    redeem: [
      {
        name: L('Star Alliance partner awards', '星空联盟伙伴的里程票', '星空聯盟夥伴的兌換機票'), value: '1.5–2.5¢',
        note: L('Partner flights use a distance-based chart; business class on Lufthansa, Swiss, ANA, United and others is often good value. Partner bookings carry a fee of about CA$39.',
          '伙伴航班按飞行距离的奖励表收分，汉莎、瑞士航空、全日空、United 等的商务舱常常很划算；订伙伴航班要付大约 39 加元的手续费。',
          '夥伴航班按飛行距離的獎勵表收點數，漢莎、瑞士航空、全日空、United 等的商務艙常常很划算；訂夥伴航班要付大約 39 加幣的手續費。'),
      },
      {
        name: L('Add a stopover', '加一次停留（Stopover）', '加一次停留（Stopover）'), value: L('An extra city for 5,000', '5,000 点多一个城市', '5,000 點多一個城市'),
        note: L('One-way international awards can add a stopover for 5,000 points.', '国际单程里程票加 5,000 点可以多停留一个城市。', '國際單程兌換機票加 5,000 點可以多停留一個城市。'),
      },
      {
        name: L('Air Canada flights', '加航自己的航班', '加航自己的航班'), value: '1.0–1.5¢',
        note: L('Prices move with demand; compare with partner flights on the same route.', '价格随行情浮动；和同一条航线的伙伴航班比一比。', '價格隨行情浮動；和同一條航線的夥伴航班比一比。'),
      },
      { name: L('Hotels, cars, merchandise', '订酒店、租车、换商品', '訂飯店、租車、換商品'), value: '<1¢', note: UNDER_1C },
    ],
    tips: [
      L('Chase, Amex, Capital One and Bilt all transfer in 1:1, so topping up is easy. Family Sharing lets up to 8 people pool points.',
        'Chase、Amex、Capital One、Bilt 都能 1:1 转进来，补点很方便；家庭共享（Family Sharing）最多 8 个人合并积分。',
        'Chase、Amex、Capital One、Bilt 都能 1:1 轉進來，補點數很方便；家庭共享（Family Sharing）最多 8 個人合併點數。'),
    ],
  },

  atmos: {
    name: L('Atmos Rewards points (Alaska & Hawaiian)', 'Atmos 积分（阿拉斯加航空、夏威夷航空）', 'Atmos 點數（阿拉斯加航空、夏威夷航空）'), unit: 'pt', cpp: 1.3,
    redeem: [
      {
        name: L('Partner awards', '伙伴航空的里程票', '夥伴航空的兌換機票'), value: '1.3–2.0¢',
        note: L('Besides Alaska and Hawaiian, points book partners such as Japan Airlines, Qatar, Cathay Pacific, British Airways and American; partner business class is the sweet spot.',
          '除了阿拉斯加、夏威夷航空，还能订日航、卡塔尔、国泰、英航、美国航空等伙伴；伙伴的商务舱最划算。',
          '除了阿拉斯加、夏威夷航空，還能訂日航、卡達、國泰、英航、美國航空等夥伴；夥伴的商務艙最划算。'),
      },
      {
        name: L('Alaska and Hawaiian flights', '阿拉斯加、夏威夷航空的航班', '阿拉斯加、夏威夷航空的航班'), value: '1.0–1.5¢',
        note: L('Prices move with demand; saver fares within the U.S. and to Hawaii can be decent.', '价格随行情浮动；美国境内、飞夏威夷的低价票还不错。', '價格隨行情浮動；美國境內、飛夏威夷的低價票還不錯。'),
      },
      { name: L('Hotels, cars and other uses', '订酒店、租车等别的用法', '訂飯店、租車等其他用法'), value: '<1¢', note: UNDER_1C },
    ],
    tips: [
      L('Alaska Mileage Plan and HawaiianMiles merged into Atmos Rewards in 2025 (1 mile = 1 point); the rules are still settling, so check the program site.',
        '2025 年阿拉斯加航空的 Mileage Plan 和 HawaiianMiles 合并成 Atmos Rewards（1 里程 = 1 点），规则还在调整，以官网为准。',
        '2025 年阿拉斯加航空的 Mileage Plan 和 HawaiianMiles 合併成 Atmos Rewards（1 哩 = 1 點），規則還在調整，以官網為準。'),
    ],
  },

  wf: {
    name: L('Wells Fargo Rewards points', 'Wells Fargo 积分', 'Wells Fargo 點數'), unit: 'pt', cpp: 1,
    sources: ['https://www.wellsfargo.com/rewards/', 'https://consumercard.wellsfargorewards.com/#/tnc',
      'https://newsroom.wf.com/news-releases/news-details/2026/Wells-Fargo-Welcomes-Wyndham-to-Rewards-Points-Transfer-Program/default.aspx',
      'https://newsroom.wf.com/news-releases/news-details/2026/Wells-Fargo-Adds-Cathay-Pacific-as-New-Rewards-Points-Transfer-Partner/default.aspx',
      'https://newsroom.wf.com/news-releases/news-details/2025/Wells-Fargo-Welcomes-JetBlue-as-Newest-Rewards-Points-Transfer-Partner/default.aspx',
      'https://www.choicehotels.com/choice-privileges/partners',
      'https://membersupport.red.virgin.com/hc/en-gb/articles/28636399421073-What-is-the-transfer-ratio-of-Wells-Fargo-Rewards-points-to-Virgin-Points',
      'https://membersupport.red.virgin.com/hc/en-gb/articles/28638837856401-If-I-transfer-my-Wells-Fargo-Rewards-Points-to-Virgin-Atlantic-Flying-Club-can-they-also-be-used-on-the-Virgin-Red-platform-and-vice-versa'],
    redeem: [
      {
        name: L('Transfer to airlines and hotels', '转航空、酒店', '轉航空、飯店'), value: '1.2–2.0¢',
        note: L('With an eligible points card: 1:1 to Flying Blue, British Airways, Aer Lingus, Iberia, Virgin Atlantic and Avianca LifeMiles, 1:2 to Choice and Wyndham; JetBlue and Cathay Pacific transfer 1:1.',
          '合格积分卡可转：1:1 转法荷航 Flying Blue、英航、爱尔兰航空、伊比利亚、维珍、Avianca LifeMiles，1:2 转 Choice、Wyndham，JetBlue、Cathay Pacific 为 1:1。',
          '合格點數卡可轉：1:1 轉法荷航 Flying Blue、英航、愛爾蘭航空、伊比利亞、維珍、Avianca LifeMiles，1:2 轉 Choice、Wyndham，JetBlue、Cathay Pacific 為 1:1。'),
      },
      {
        name: L('Cash and statement credit', '换现金、抵账单', '換現金、折抵帳單'), value: VARIES,
        note: L('Redeem to an eligible account at the quoted rate. Redeem for Purchases is online only: at least 100 points in the rewards account, a transaction of at least $1, and enough rewards to cover it in full. Credits take 5–7 business days and do not replace required payments. Redemptions are final.',
          '可按报价兑换至合格账户。「抵扣已购消费」仅在线办理：奖励账户至少有 100 点，单笔消费至少 $1，且须有足够奖励全额抵扣。账单抵扣需 5–7 个工作日，仍须按时还款；兑换不可撤销。',
          '可依報價兌換至合格帳戶。「折抵已購消費」僅線上辦理：獎勵帳戶至少有 100 點，單筆消費至少 $1，且須有足夠獎勵全額折抵。帳單折抵需 5–7 個工作日，仍須按時繳款；兌換不可撤銷。'),
      },
      {
        name: L('Travel and gift cards', '订旅行、礼品卡', '訂旅遊、禮物卡'), value: VARIES,
        note: L('Redeem for travel or physical/digital gift cards at the displayed price. Travel bookings require an email address on online banking; additional taxes and fees may apply.',
          '可按显示的报价兑换旅行或实体、电子礼品卡。旅行预订须在网银登记电子邮箱，可能另收税费。',
          '可依顯示的報價兌換旅遊或實體、電子禮物卡。旅遊預訂須在網銀登錄電子信箱，可能另收稅費。'),
      },
      {
        name: L('Pay with Rewards / PayPal', 'Pay with Rewards / PayPal 付款', 'Pay with Rewards / PayPal 付款'), value: VARIES,
        note: L('Use rewards toward qualifying online purchases at participating Pay with Rewards merchants, including PayPal. Enable rewards sharing first; authorized users with access to the card can then view and redeem rewards. No rewards are earned on the redeemed portion; merchant return and cancellation policies apply.',
          '可在参与 Pay with Rewards 的商家（包括 PayPal）用奖励抵扣合格网购；须先开启奖励共享，有权使用该卡的 AU 随后可查看并兑换奖励。抵扣部分不攒奖励，退货及取消依商家规则。',
          '可在參與 Pay with Rewards 的商家（包括 PayPal）用獎勵折抵合格網購；須先開啟獎勵共享，有權使用該卡的附卡持卡人隨後可查看並兌換獎勵。折抵部分不累積獎勵，退貨及取消依商家規則。'),
      },
    ],
    partners: ['Air France-KLM Flying Blue 1:1', 'British Airways Executive Club 1:1', 'Aer Lingus AerClub 1:1', 'Iberia Plus 1:1', 'Virgin Atlantic Flying Club / Virgin Red 1:1',
      'Avianca LifeMiles 1:1', 'Choice Privileges 1:2', 'JetBlue TrueBlue 1:1', 'Wyndham Rewards 1:2', 'Cathay Pacific Asia Miles 1:1'],
    pending: [{ on: 'redeem:1', text: L('Current cash conversion rates, ATM reward redemption availability and any ATM minimum remain unconfirmed.',
      '当前现金兑换比例、ATM 奖励取现是否仍可用及门槛待确认。',
      '目前現金兌換比例、ATM 獎勵提領是否仍可用及門檻待確認。') }],
    tips: [
      L('Authorized Users may redeem through participating Pay with Rewards merchants when reward sharing is enabled; outside that feature they cannot redeem the account’s rewards.',
        '开启奖励共享后，AU 可在参与 Pay with Rewards 的商家兑换；除此功能外，AU 不能兑换该账户的奖励。',
        '開啟獎勵共享後，附卡可在參與 Pay with Rewards 的商家兌換；除此功能外，附卡不能兌換該帳戶的獎勵。'),
      L('Virgin Points transfer 1:1 using a Flying Club number or Virgin Red ID; linked accounts share the balance on both platforms. Flying Club enrollment is required for flight rewards.',
        'Virgin Points 按 1:1 转入，可使用 Flying Club 号码或 Virgin Red ID；关联后两平台共用积分，兑换航班须加入 Flying Club。',
        'Virgin Points 依 1:1 轉入，可使用 Flying Club 號碼或 Virgin Red ID；連結後兩平台共用點數，兌換航班須加入 Flying Club。'),
      L('Autograph, Autograph Journey and select legacy points cards support transfers; confirm eligibility and any rewards-combining rules for your product.',
        'Autograph、Autograph Journey 及部分旧版积分卡支持转点；具体产品资格及奖励合并规则以条款为准。',
        'Autograph、Autograph Journey 及部分舊版點數卡支援轉點；具體產品資格及獎勵合併規則依條款為準。'),
      L('Valued here at an estimated 1¢ a point (the current cash rate is unconfirmed); if you transfer to airlines, raise it in Settings → Point values.',
        '默认按每点 1¢ 估算（换现金的比例待确认）；常转航空的话，在「设置 → 积分估值」里调高。',
        '預設按每點 1¢ 估算（換現金的比例待確認）；常轉航空的話，在「設定 → 點數估值」裡調高。'),
    ],
  },

  boa: {
    name: L('Bank of America points', 'Bank of America 积分', 'Bank of America 點數'), unit: 'pt', cpp: 1,
    sources: ['https://www.bankofamerica.com/credit-cards/products/travel-rewards-credit-card/',
      'https://secure.bankofamerica.com/apply-now-services/credit-cards/rest/get-disclosures/v1/usa/show-in-browser?cId=4079331&isMobile=true&locale=en_US&poCd=U4',
      'https://mlaem.fs.ml.com/content/dam/ML/pdfs/sheet-08-24-0130_f_ada_100924.pdf',
      'https://info.bankofamerica.com/en/rewards/bofa-rewards', 'https://secure.bankofamerica.com/apply-now-services/credit-cards/rest/get-disclosures/v1/usa/show-in-browser?cId=4079485&isMobile=true&locale=en_US&poCd=UN',
      'https://www.bankofamerica.com/credit-cards/products/premium-rewards-elite-credit-card/'],
    redeem: [
      {
        name: L('Statement credit for travel and dining', '抵旅行、餐饮消费', '折抵旅遊、餐飲消費'), value: '1¢',
        note: L('Travel Rewards: 1¢ per point for eligible travel or dining purchases within the preceding 12 months, limited to the most recent 2,500 qualifying purchases; redemptions start at 2,500 points. Some travel-related purchases, including in-flight goods and duty-free shopping, are excluded.',
          'Travel Rewards：每点 1¢ 抵过去 12 个月内最近 2,500 笔合格旅行或餐饮消费，2,500 点起兑；机上商品、免税店等部分旅行相关消费不适用。',
          'Travel Rewards：每點 1¢ 折抵過去 12 個月內最近 2,500 筆合格旅遊或餐飲消費，2,500 點起兌；機上商品、免稅店等部分旅遊相關消費不適用。'),
      },
      {
        name: L('Bank of America Travel Center', 'Bank of America Travel Center 订旅行', 'Bank of America Travel Center 訂旅遊'), value: VARIES,
        note: L('Direct point bookings and prices depend on the card program. Premium Rewards lists Travel Center point redemptions; Elite offers 20% savings on airfare paid with points through BofA Travel or the Concierge. Travel Rewards offers travel-and-dining statement credits; direct Travel Center point-payment eligibility remains unconfirmed.',
          '直接用点订旅行的资格和报价依卡片计划而定；Premium Rewards 列有 Travel Center 用点兑换，Elite 经 BofA Travel 或礼宾服务用点订机票可省 20%。Travel Rewards 可抵旅行和餐饮账单；Travel Center 直接用点付款的资格仍待确认。',
          '直接以點數訂旅遊的資格與報價依卡片計畫而定；Premium Rewards 列有 Travel Center 點數兌換，Elite 經 BofA Travel 或禮賓服務以點數訂機票可省 20%。Travel Rewards 可折抵旅遊與餐飲帳單；Travel Center 直接以點數付款的資格仍待確認。'),
      },
      {
        name: L('Cash into a BoA or Merrill account', '存进 BoA / Merrill 账户', '存入 BoA／Merrill 帳戶'), value: '0.6–1¢',
        note: L('Travel Rewards cash is 0.6¢ per point: 2,500 points = $15, by check or deposit to an eligible BoA or Merrill account. Current Premium Rewards terms confirm 1¢ per point, from 2,500 points, for cash including eligible BoA/Merrill deposits or statement credits; its Travel Center and gift-card redemptions are also listed. Travel Rewards gift cards start at 3,125 points and have variable value.',
          'Travel Rewards 换现金每点 0.6¢，2,500 点兑 $15，可选支票或存入合格 BoA／Merrill 账户。当前 Premium Rewards 条款确认每点 1¢、2,500 点起兑，可换现金（含合格 BoA／Merrill 存款或账单抵扣），也列有 Travel Center 和礼品卡兑换。Travel Rewards 礼品卡 3,125 点起兑，价值随礼品卡而变。',
          'Travel Rewards 換現金每點 0.6¢，2,500 點兌 $15，可選支票或存入合格 BoA／Merrill 帳戶。目前 Premium Rewards 條款確認每點 1¢、2,500 點起兌，可換現金（含合格 BoA／Merrill 存款或帳單折抵），也列有 Travel Center 和禮物卡兌換。Travel Rewards 禮物卡 3,125 點起兌，價值隨禮物卡而變。'),
      },
    ],
    tips: [
      L('Travel Rewards and Premium Rewards points do not expire while the account is open with active charging privileges. Voluntary closure or closure for inactivity allows 90 days to redeem; other bank closures forfeit points immediately.',
        'Travel Rewards 与 Premium Rewards 账户保持开放且具有有效签账权限时，积分不过期；主动停卡或因不活跃被停卡后须在 90 天内兑换，银行因其他原因停卡则立即失去积分。',
        'Travel Rewards 與 Premium Rewards 帳戶維持開放且具有效簽帳權限時，點數不會到期；主動停卡或因不活躍被停卡後須在 90 天內兌換，銀行因其他原因停卡則立即失去點數。'),
      L('BofA Rewards adds 10%, 25%, 50% or 75% to eligible card rewards at Member, Preferred Plus, Preferred Honors or Premier tiers. Set the actual boost on the card for Which card; legacy Preferred Rewards tier names do not identify the current tier.',
        'BofA Rewards 的 Member／Preferred Plus／Preferred Honors／Premier 对合格卡奖励分别加成 10%／25%／50%／75%。在卡上填实际「加成」，「用哪张卡」会采用；旧 Preferred Rewards 等级名称不能直接当作当前等级。',
        'BofA Rewards 的 Member／Preferred Plus／Preferred Honors／Premier 對合格卡片回饋分別加成 10%／25%／50%／75%。在卡上填實際「加成」，「刷哪張卡」會採用；舊 Preferred Rewards 等級名稱不能直接當作目前等級。'),
      L('Redemption value depends on the card and method; Travel Rewards cash is worth less than eligible travel-and-dining credits. Check the applicable rewards program before redeeming.',
        '兑换价值取决于卡片及方式；Travel Rewards 换现金比抵合格旅行和餐饮消费低。兑换前查看对应奖励计划。',
        '兌換價值取決於卡片及方式；Travel Rewards 換現金比折抵合格旅遊與餐飲消費低。兌換前查看對應回饋計畫。'),
    ],
  },

  usb: {
    name: L('U.S. Bank Altitude points', 'U.S. Bank 积分', 'U.S. Bank 點數'), unit: 'pt', cpp: 1,
    redeem: [
      {
        name: L('Real-Time Rewards', '实时抵扣（Real-Time Rewards）', '即時折抵（Real-Time Rewards）'), value: '—',
        note: L('Enroll and reply to an eligible purchase message within 24 hours to redeem points. Eligible purchases, minimum amounts and point values depend on the card and the redemption quote.',
          '登记后，可在合格消费短信发出后 24 小时内回复兑换。可抵消费、最低金额和所需积分以对应卡种及当次报价为准。',
          '登錄後，可在合格消費簡訊發出後 24 小時內回覆兌換。可折抵消費、最低金額與所需點數以對應卡種及當次報價為準。'),
      },
      {
        name: L('Travel through U.S. Bank', '在 U.S. Bank 的旅行网站订', '在 U.S. Bank 的旅遊網站訂'), value: '—',
        note: L('Book through the Travel Center or by phone; use the price and point amount shown for the reservation.', '通过 Travel Center 或电话预订，以该笔预订显示的金额和所需积分为准。', '透過 Travel Center 或電話預訂，以該筆預訂顯示的金額與所需點數為準。'),
      },
      {
        name: L('Cash back or statement credit', '换现金 / 抵账单', '換現金／折抵帳單'), value: '—',
        note: L('Redeem for a deposit to an eligible U.S. Bank account or a statement credit, at the quoted point amount. Statement credits do not count as the minimum payment.', '可按报价兑换至合格 U.S. Bank 账户或抵账单；账单返还不算最低还款。', '可依報價兌換至合格 U.S. Bank 帳戶或折抵帳單；帳單回饋不計入最低應繳款。'),
      },
      {
        name: L('Gift cards and merchandise', '礼品卡、商品', '禮物卡、商品'), value: '—',
        note: L('Available items and required points are listed in the Rewards Center and may change.', '可兑换商品、礼品卡及所需积分以 Rewards Center 当时提供的内容为准。', '可兌換商品、禮物卡與所需點數以 Rewards Center 當時提供的內容為準。'),
      },
    ],
    tips: [
      L('Eligible accounts may have travel-partner transfers in the Rewards Center. Available partners, ratios and product eligibility depend on the program; check them before transferring.', '符合条件的账户可能在 Rewards Center 提供旅行伙伴转点；可用伙伴、比例和卡种资格依计划而定，转出前确认。', '符合條件的帳戶可能在 Rewards Center 提供旅遊夥伴轉點；可用夥伴、比例與卡種資格依計畫而定，轉出前確認。'),
    ],
    pending: [
      { on: 'redeem:0', text: L('Current redemption quote and product eligibility', '当前兑换报价及卡种资格', '目前兌換報價與卡種資格') },
      { on: 'redeem:1', text: L('Current travel redemption quote', '当前旅行兑换报价', '目前旅遊兌換報價') },
      { on: 'partners', text: L('Available partners, transfer ratios and product eligibility', '可用伙伴、转点比例及卡种资格', '可用夥伴、轉點比例與卡種資格') },
    ],
    sources: ['https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits/program-rules'],
  },

  bilt: {
    name: L('Bilt Points', 'Bilt 积分', 'Bilt 點數'), unit: 'pt', cpp: 1.5,
    redeem: [
      {
        name: L('Transfer to Hyatt and airlines', '转凯悦和航空公司', '轉凱悅和航空公司'), value: '1.3–2.5¢',
        note: L('1:1 to World of Hyatt, United, Aeroplan, Flying Blue, Turkish, British Airways, Virgin Atlantic and more. Rent Day (the 1st of each month) often brings transfer bonuses.',
          '1:1 转凯悦、United、加航 Aeroplan、法荷航 Flying Blue、土耳其航空、英航、维珍等；每月 1 号的 Rent Day 常有转点加成。',
          '1:1 轉凱悅、United、加航 Aeroplan、法荷航 Flying Blue、土耳其航空、英航、維珍等；每月 1 號的 Rent Day 常有轉點加碼。'),
      },
      {
        name: L('Bilt Travel', 'Bilt 旅行网站', 'Bilt 旅遊網站'), value: '1–1.25¢',
        note: L('Booking flights or hotels with points through Bilt is worth about 1–1.25¢ a point (check the current rate).',
          '在 Bilt 网站上用积分订机票、酒店，每点大约 1–1.25¢（以 Bilt 为准）。',
          '在 Bilt 網站上用點數訂機票、飯店，每點大約 1–1.25¢（以 Bilt 為準）。'),
      },
      {
        name: L('Rent, statement credit, shopping', '付房租、抵账单、购物', '付房租、折抵帳單、購物'), value: '≈0.5¢',
        note: L('Low value, around half a cent a point; transfer instead.', '价值很低（每点大约半美分），不如转点。', '價值很低（每點大約半美分），不如轉點。'),
      },
    ],
    partners: ['World of Hyatt 1:1', 'IHG One Rewards 1:1', 'Marriott Bonvoy 1:1', 'Hilton Honors 1:1', 'Accor Live Limitless 3:2', 'United MileagePlus 1:1', 'Air Canada Aeroplan 1:1', 'Air France-KLM Flying Blue 1:1', 'Turkish Miles&Smiles 1:1', 'British Airways Executive Club 1:1', 'Aer Lingus AerClub 1:1', 'Iberia Plus 1:1', 'Virgin Atlantic Flying Club 1:1', 'Avianca LifeMiles 1:1', 'Emirates Skywards 1:1', 'Cathay Pacific Asia Miles 1:1', 'Atmos Rewards 1:1', 'JetBlue TrueBlue 1:1', 'Virgin Red 1:1', 'TAP Miles&Go 1:1', 'Southwest Rapid Rewards 1:1', 'Japan Airlines Mileage Bank 1:1', 'Qatar Airways Privilege Club 1:1', 'Etihad Guest 1:1', 'Lufthansa Miles & More 1:1', 'Wyndham Rewards 1:1', 'I Prefer Hotel Rewards 1:2', 'Amtrak Guest Rewards 2:1'],
    sources: ['https://support.biltrewards.com/hc/en-us/articles/19086448638989-Bilt-s-Transfer-Partners', 'https://www.bilt.com/terms/transfer-partners'],
    tips: [
      L('In 2026 Bilt moved its card from Wells Fargo to Cardless and changed how rent and everyday spending earn points; check the Bilt app for the current rules.',
        '2026 年 Bilt 的卡从 Wells Fargo 换成 Cardless 发卡，房租和日常消费怎么攒点也改了，以 Bilt App 为准。',
        '2026 年 Bilt 的卡從 Wells Fargo 換成 Cardless 發卡，房租和日常消費怎麼累積點數也改了，以 Bilt App 為準。'),
      L('Transfers require linked partner accounts in your own name. Blue members: minimum 2,000 points; Silver, Gold and Platinum: 1,000. All transfers are in 1,000-point increments and cannot be reversed; allow up to 48 hours, or 72 hours for Southwest. Partner limits and promotions may apply.',
        '须关联本人同名伙伴账户。Blue 最低 2,000 点，Silver／Gold／Platinum 最低 1,000 点；均以 1,000 点为单位，转出不可撤销。最多预留 48 小时，Southwest 为 72 小时；另有伙伴上限及活动条款。',
        '須連結本人同名夥伴帳戶。Blue 最低 2,000 點，Silver／Gold／Platinum 最低 1,000 點；均以 1,000 點為單位，轉出不可撤銷。最多預留 48 小時，Southwest 為 72 小時；另有夥伴上限及活動條款。'),
    ],
  },

  cash: {
    name: L('Cash back', '返现', '現金回饋'), unit: 'cash', cpp: 1,
    sources: ['https://www.capitalone.com/credit-cards/cash-back/', 'https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/'],
    redeem: [
      {
        name: L('Statement credit', '抵账单', '折抵帳單'), value: '1¢',
        note: L('Applied to the card balance; usually any amount, though some issuers want $25 or more.',
          '直接抵这张卡的欠款；大多没有最低金额，有的发卡行要满 $25。',
          '直接折抵這張卡的帳款；大多沒有最低金額，有的發卡機構要滿 $25。'),
      },
      {
        name: L('Deposit to a bank account', '存进银行账户', '存入銀行帳戶'), value: '1¢',
        note: L("Direct deposit to checking or savings; some cards only deposit to the issuer's own accounts.",
          '直接存进支票或储蓄账户；有的卡只能存进发卡行自己的账户。',
          '直接存入支票或儲蓄帳戶；有的卡只能存入發卡機構自己的帳戶。'),
      },
      {
        name: L('Gift cards or paying at checkout', '礼品卡、结账时直接用', '禮物卡、結帳時直接用'), value: '1¢',
        note: L('Usually 1¢; some issuers (Discover, for one) sometimes discount partner gift cards.',
          '一般 1¢；有的发卡行（比如 Discover）部分礼品卡有折扣。',
          '通常 1¢；有的發卡機構（例如 Discover）部分禮物卡有折扣。'),
      },
      {
        name: L('Convert to travel points', '换成能转点的积分', '換成能轉點的點數'), value: L('1¢ or more', '1¢ 或更多', '1¢ 或更多'),
        note: L('Capital One confirms that some Business cash-back accounts can move rewards into an eligible miles account. Eligibility and the offered conversion must be confirmed; no universal cash-to-mile ratio is verified. Chase Freedom and Citi Double Cash already earn UR / TY points.',
          'Capital One 确认部分 Business 返现账户可转奖励到合格里程账户，资格及当次比例须确认，未核实统一现金转里程比例。Chase Freedom、Citi Double Cash 本来就赚 UR／TY 积分。',
          'Capital One 確認部分 Business 現金回饋帳戶可轉回饋到合格哩程帳戶，資格及當次比例須確認，未核實統一現金轉哩程比例。Chase Freedom、Citi Double Cash 本來就累積 UR／TY 點數。'),
      },
    ],
    tips: [
      L('Redeem before you close a card: unredeemed cash back can be lost.', '关卡前先把返现提出来，没提的可能就没了。', '停卡前先把現金回饋領出來，沒領的可能就沒了。'),
      L('Eligible Bank of America cash back cards also receive the BofA Rewards tier bonus (10–75%); enter your actual eligible boost on the card.',
        '合格 Bank of America 返现卡也有 BofA Rewards 等级加成（10%–75%）；在卡上填写实际适用的「加成」。',
        '合格 Bank of America 現金回饋卡也有 BofA Rewards 等級加碼（10%–75%）；在卡上填寫實際適用的「加成」。'),
    ],
  },

  apple: {
    name: L('Apple Daily Cash', 'Apple 每日返现（Daily Cash）', 'Apple 每日現金回饋（Daily Cash）'), unit: 'cash', cpp: 1,
    sources: ['https://learn.applecard.apple/unlimited-daily-cash', 'https://learn.applecard.apple/benefits', 'https://support.apple.com/en-us/120401', 'https://learn.applecard.apple/transition', 'https://support.apple.com/en-us/119575', 'https://support.apple.com/en-us/108334'],
    redeem: [
      {
        name: L('Deposit into Apple Card Savings', '存进 Apple Card 储蓄账户', '存入 Apple Card 儲蓄帳戶'), value: L('1¢ + interest', '1¢（还能赚利息）', '1¢（還能賺利息）'),
        note: L('Daily Cash can go straight into the high-yield Savings account (set it up in Wallet) and earn interest. No fees, minimum deposit or balance requirement; transfers out to a bank usually take 1–3 business days (transfer limits apply). Only Owners and Co-Owners can open Savings; Family Participants can direct Daily Cash to Apple Cash, not Savings.',
          'Daily Cash 可以自动存进高息储蓄账户（Savings，在钱包 App 里设置），赚利息；没有费用、没有最低存款和余额要求，转出到银行一般要 1–3 个工作日（有转账限额）；只有账户所有者和共同所有者能开 Savings，Family 参与者可将 Daily Cash 转入 Apple Cash，不能转入 Savings。',
          'Daily Cash 可以自動存入高利儲蓄帳戶（Savings，在「錢包」App 裡設定），賺利息；沒有費用、沒有最低存款和餘額要求，轉出到銀行一般要 1–3 個工作天（有轉帳限額）；只有帳戶所有人和共同所有人能開立 Savings，Family 參與者可將 Daily Cash 轉入 Apple Cash，不能轉入 Savings。'),
      },
      {
        name: L('Apple Cash balance', 'Apple Cash 余额', 'Apple Cash 餘額'), value: '1¢',
        note: L('Spend it with Apple Pay, send it in Messages, or transfer it to a bank (free in 1–3 business days; Instant Transfer to a debit card costs 1.7%, min $0.25, max $25). Transfers to a U.S. bank are limited to $10,000 per transfer and $20,000 in seven days; Apple Cash Family transfers to a bank or debit card are limited to $2,000 per transfer and $4,000 in seven days.',
          '用 Apple Pay 花、在信息 App 里发给别人，或者转到银行（1–3 个工作日免费；即时转到借记卡收 1.7%，最少 $0.25、最多 $25）。转至美国银行每笔最多 $10,000、七天内 $20,000；Apple Cash Family 转至银行或借记卡每笔最多 $2,000、七天内 $4,000。',
          '用 Apple Pay 消費、在「訊息」App 裡傳給別人，或轉到銀行（1–3 個工作天免費；即時轉到簽帳金融卡收 1.7%，最低 $0.25、最高 $25）。轉至美國銀行每筆最多 $10,000、七天內 $20,000；Apple Cash Family 轉至銀行或簽帳金融卡每筆最多 $2,000、七天內 $4,000。'),
      },
      {
        name: L('Pay down Apple Card', '还 Apple Card 的欠款', '繳 Apple Card 的帳款'), value: '1¢',
        note: L("If you haven't chosen Savings or Apple Cash for your Daily Cash, it builds up and can be applied to your Apple Card balance when you pay your bill.",
          '没选 Daily Cash 存到哪里（储蓄账户或 Apple Cash）时先攒着，还 Apple Card 时可以拿来抵欠款。',
          '沒選 Daily Cash 存到哪裡（儲蓄帳戶或 Apple Cash）時先累積著，繳 Apple Card 帳款時可以拿來折抵。'),
      },
    ],
    expiry: L("Daily Cash doesn't expire.", 'Daily Cash 不会过期。', 'Daily Cash 不會過期。'),
    tips: [
      L('Choose one Daily Cash destination at a time; it cannot be split between Savings and Apple Cash. Returns charge the Daily Cash back to Apple Card. Participants under 18 need the family organizer to set up Apple Cash.',
        'Daily Cash 一次只能选一个去处，不能拆分到 Savings 和 Apple Cash；退货时对应返现会扣回 Apple Card。未满 18 岁的参与者须由家庭组织者设置 Apple Cash。',
        'Daily Cash 一次只能選一個去處，不能拆分到 Savings 和 Apple Cash；退貨時對應現金回饋會扣回 Apple Card。未滿 18 歲的參與者須由家庭組織者設定 Apple Cash。'),
      L('Daily Cash arrives every day, not monthly.', 'Daily Cash 每天到账（不是每月）。', 'Daily Cash 每天入帳（不是每月）。'),
      L("Apple and Chase officially announced on January 7, 2026 that Chase will become the new Apple Card issuer (transition expected in about 24 months). Until then Goldman Sachs Bank USA is the issuer and provides Savings; watch Apple's notices for what changes, including Savings.",
        '2026 年 1 月 7 日 Apple 和 Chase 正式宣布 Chase 将成为 Apple Card 的新发卡行（预计过渡大约 24 个月）。在那以前发卡行和储蓄账户的提供方仍是 Goldman Sachs Bank USA；储蓄账户等会怎么变，以 Apple 的通知为准。',
        '2026 年 1 月 7 日 Apple 和 Chase 正式宣布 Chase 將成為 Apple Card 的新發卡銀行（預計過渡大約 24 個月）。在那之前發卡銀行和儲蓄帳戶的提供方仍是 Goldman Sachs Bank USA；儲蓄帳戶等會怎麼變，以 Apple 的通知為準。'),
    ],
  },

  costco: {
    name: L('Costco Reward Certificate', 'Costco 年度返现券', 'Costco 年度回饋券'), unit: 'cash', cpp: 1,
    sources: ['https://www.citi.com/CRD/PDF/faqs.pdf', 'https://www.citi.com/credit-cards/credit-card-rewards/earn-cash-back-with-costco-credit-card'],
    redeem: [
      {
        name: L('Cash at the register', '在收银台换现金', '在結帳櫃檯換現金'), value: '1¢',
        note: L('Redeem at a U.S. Costco warehouse, including Puerto Rico. Costco may pay by check or electronic transfer. An already-issued certificate can still be redeemed for cash at member services after membership ends.',
          '在美国及波多黎各 Costco 门店兑换；门店可用支票或电子转账支付。会员失效后，已签发的券仍可在会员服务台兑换现金。',
          '在美國及波多黎各 Costco 賣場兌換；賣場可用支票或電子轉帳支付。會員失效後，已核發的券仍可在會員服務櫃檯兌換現金。'),
      },
      {
        name: L('Spend it in the warehouse', '在店里抵购物', '在賣場折抵購物'), value: '1¢',
        note: L('Use it toward merchandise in a U.S. warehouse; any balance is paid in cash. Not valid on Costco.com, Costco Travel, the Costco app or as a card payment.',
          '可抵美国门店商品，差额给现金；不可用于 Costco.com、Costco Travel、Costco App 或还卡款。',
          '可折抵美國賣場商品，差額給現金；不可用於 Costco.com、Costco Travel、Costco App 或繳卡款。'),
      },
      {
        name: L('Letting it expire', '过期作废', '過期作廢'), value: '0¢',
        note: L("The certificate comes with the February statement and expires December 31 that year; don't forget it.",
          '返现券随 2 月的账单出来，当年 12 月 31 日过期，别忘了用。',
          '回饋券隨 2 月的帳單出來，當年 12 月 31 日到期，別忘了用。'),
      },
    ],
    tips: [
      L('The Executive membership 2% reward is a separate certificate from Costco, not part of the card rewards.',
        'Executive 会员的 2% 返现是 Costco 另外给的券，和信用卡返现不是一回事。',
        'Executive 會員的 2% 回饋是 Costco 另外給的券，和信用卡回饋不是同一件事。'),
      L('Cancelling Costco membership forfeits rewards not yet issued, unless prohibited by law. Citi’s FAQ permits cash redemption of an issued certificate after membership ends, while its educational article requires membership; this conflict remains unresolved.',
        '取消 Costco 会员会失去尚未签发的奖励，法律禁止的除外。Citi FAQ 允许会员失效后兑已签发的券，但科普页要求维持会员；这项冲突尚未解决。',
        '取消 Costco 會員會失去尚未核發的獎勵，法律禁止的除外。Citi FAQ 允許會員失效後兌換已核發的券，但說明頁要求維持會員；這項衝突尚未解決。'),
    ],
  },

  macys: {
    name: L("Macy's Star Money", "Macy's Star Money", "Macy's Star Money"), unit: 'cash', cpp: 1,
    sources: ['https://www.macys.com/customer-service/articles/macys-star-rewards-terms-conditions'],
    redeem: [
      {
        name: L("In Macy's stores", "在 Macy's 门店用", "在 Macy's 門市用"), value: '1¢',
        note: L("Every 1,000 points becomes $10 in Star Money; use it at checkout with your Macy's card or Star Rewards account.",
          "每 1,000 点变成 $10 Star Money，结账时用 Macy's 卡或者报 Star Rewards 账户就能抵。",
          "每 1,000 點變成 $10 Star Money，結帳時用 Macy's 卡或報 Star Rewards 帳戶就能折抵。"),
      },
      {
        name: L('On macys.com and the app', '在 macys.com、App 上用', '在 macys.com、App 上用'), value: '1¢',
        note: L("Redeem for eligible Macy's, Backstage or macys.com purchases; no cash, gift cards, services or card payments. In-store virtual wallets other than Macy's Pay or self-checkout are excluded. No shipments outside the U.S. or departments without a Macy’s register; online furniture and mattress redemptions require Customer Care.", "可抵 Macy's、Backstage、macys.com 合格消费，不可换现金、礼品卡、服务或还卡款；门店不支持除 Macy's Pay 或自助结账以外的电子钱包。不可用于寄往美国以外的订单或不使用 Macy’s 收银系统的部门；网上家具、床垫订单兑换须联系客户服务。", "可折抵 Macy's、Backstage、macys.com 合格消費，不可換現金、禮物卡、服務或繳卡款；門市不支援除 Macy's Pay 或自助結帳以外的電子錢包。不可用於寄往美國以外的訂單或不使用 Macy’s 收銀系統的部門；網路家具、床墊訂單兌換須聯絡客服。"),
      },
      {
        name: L('Letting it expire', '过期作废', '過期作廢'), value: '0¢',
        note: L('Star Money expires 30 calendar days after issuance, at midnight Eastern Time. Partial redemption does not extend the original expiry.',
          'Star Money 签发后 30 个自然日到期，截止为到期日美国东部时间午夜；部分使用不延长原到期日。',
          'Star Money 核發後 30 個日曆天到期，截止為到期日美國東部時間午夜；部分使用不延長原到期日。'),
      },
    ],
    expiry: L('Star Money: 30 calendar days. Closing the card account or 12 months without a rewards-earning purchase can forfeit outstanding points and rewards.', 'Star Money 有效期为 30 个自然日；关卡或连续 12 个月无合格攒点消费可能失去剩余积分及奖励。', 'Star Money 效期為 30 個日曆天；停卡或連續 12 個月無合格累積點數消費可能失去剩餘點數及獎勵。'),
    tips: [
      L("Rewards from spending elsewhere on the Macy's card also turn into Star Money that only works at Macy's; for everyday spending a regular cash back card is usually better.",
        "Macy's 卡在别处刷攒的也变成只能在 Macy's 用的 Star Money；日常消费一般用普通返现卡更好。",
        "Macy's 卡在別處刷累積的也變成只能在 Macy's 用的 Star Money；日常消費通常用一般現金回饋卡更好。"),
      L("Any cardholder or authorized user on the account may redeem its Star Money. Returns may be refunded as replacement Star Money, a Happy Returns Card or a merchandise certificate; rewards cannot be combined across accounts or transferred, except as provided by law.",
        "账户的持卡人及授权用户均可兑换 Star Money。退货可能退为替代 Star Money、Happy Returns Card 或商品券；除法律规定外，奖励不可跨账户合并或转让。",
        "帳戶的持卡人及附卡人均可兌換 Star Money。退貨可能退為替代 Star Money、Happy Returns Card 或商品券；除法律規定外，獎勵不可跨帳戶合併或轉讓。"),
    ],
  },
});
