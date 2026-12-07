// @ts-check
// 核对清单：官方完整清单的每一项和本地资料的对应关系（每周核对时照官网写：执行器开的 Claude 改这个文件，人手动核对也改它）。
// 规矩、写法见 docs/CATALOG.md「核对清单」；对照的算法在 src/core/coverage.js。
// 键是实体：'card:<资料库的卡 id>'（以后还有 'program:<积分>'、'issuer:<发卡行>'、'deposit:<存款产品>'）。没写的实体 = 还没对照过官方清单：
// 这张卡最多算「部分核对」，不能算完整成功。每一项：name 官方怎么叫、src 来源链接、kind 哪一种（credit 定期额度 / perUse 按次或按预订 /
// spend 消费达标 / info 会籍、保险、其他说明 / unknown 没能确认或暂不支持追踪）、local 对应的本地项目（benefit:<key>、earn:<序号>、perk:<序号>、fee、name）、
// status（mapped 对上了 / info 只作说明 / untracked 暂不支持追踪、App 里另外列出来 / missing 还没处理 / unconfirmed 没能确认）、note（给人看的一句，L()）。
// 测试查写法和对照的规则；写的对不对要看是不是照官网写的，测试证明不了。
import { L } from './l.js';

/** @typedef {import('../core/coverage.js').Coverage} Coverage */

// 本轮已读 Aspire 产品页的 25 项福利和完整福利条款；独立保险说明仍打不开。
const ASPIRE_TERMS = 'https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false';
const ASPIRE_PAGE = 'https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/';
const ACCOUNT = L("Account service, not a periodic allowance; use Amex for availability and operation.", "账户服务，不是定期额度，办理及使用以 Amex 为准。", "帳戶服務，不是定期額度，辦理及使用以 Amex 為準。");
const BOOKING = L("Listed in the benefit terms; provider and booking conditions apply. No fixed credit or spending progress is tracked here.", "福利条款中列有此项目，须符合服务商及预订条件；此处不按固定额度或消费进度追踪。", "福利條款中列有此項目，須符合服務商及訂房條件；此處不依固定額度或消費進度追蹤。");
const DISCLOSURE = L("Disclosure in the benefit terms, not a credit or earning rule; nothing to track.", "福利条款里的说明，不是额度也不是攒点规则，没有要追踪的。", "福利條款裡的說明，不是額度也不是累積點數規則，沒有要追蹤的。");
const COMMUNITY = L("Classified as experience, not issuer terms. No official confirmation found; the U.S. application-frequency guidance page could not be opened.", "已标为经验，非发卡行条款；未找到官方确认，美国申卡频率说明页打不开。", "已標為經驗，非發卡銀行條款；未找到官方確認，美國申卡頻率說明頁打不開。");

/** @type {Readonly<Record<string, Coverage>>} */
// 2026-12-07，运行 20261207-70232-2d8e3f：指定卡及两个共用实体；未读到的细项保留为待确认。
export const COVERAGE = Object.freeze({
  'card:amex-hilton-aspire': { at: '2026-12-07', items: [
      { name: "Hilton Honors American Express Aspire Card", src: ASPIRE_PAGE, kind: 'info', local: 'name', status: 'mapped' },
      { name: "Annual fee: $550", src: ASPIRE_TERMS, kind: 'info', local: 'fee', status: 'mapped' },
      { name: "Issued by American Express National Bank", src: ASPIRE_TERMS, kind: 'info', local: 'bank', status: 'mapped' },
      { name: "$100 Property Credit", src: ASPIRE_TERMS, kind: 'perUse', local: 'benefit:property', status: 'mapped' },
      { name: "$200 Flight Credit", src: ASPIRE_TERMS, kind: 'credit', local: 'benefit:flight', status: 'mapped' },
      { name: "$219 CLEAR+ Credit", src: ASPIRE_TERMS, kind: 'credit', local: 'benefit:clear', status: 'mapped' },
      { name: "$400 Hilton Resort Credit", src: ASPIRE_TERMS, kind: 'credit', local: 'benefit:resort', status: 'mapped' },
      { name: "Account Manager", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: ACCOUNT },
      { name: "Adding an Additional Card Member", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: ACCOUNT },
      { name: "American Express Venue Collection", src: ASPIRE_TERMS, kind: 'info', local: 'perk:13', status: 'info' },
      { name: "American Express Venue Collection Concessions Statement Credit (10% up to $250 per calendar year; offer ends 2026-12-31)", src: ASPIRE_TERMS, kind: 'credit', local: 'perk:16', status: 'info' },
      { name: "American Express Venue Collection Entrances and Fast Lanes", src: ASPIRE_TERMS, kind: 'info', local: 'perk:13', status: 'info' },
      { name: "American Express App", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: ACCOUNT },
      { name: "Amex Offers", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: L("Enroll-first merchant offers that differ by Card Member; not a fixed card benefit.", "先登记才能用的商家优惠，每个人不一样，不是这张卡固定的福利。", "先登錄才能用的商家優惠，每個人不一樣，不是這張卡固定的福利。") },
      { name: "Amex Preferred Tickets", src: ASPIRE_TERMS, kind: 'info', local: 'perk:12', status: 'info' },
      { name: "Amex Presale Tickets", src: ASPIRE_TERMS, kind: 'info', local: 'perk:12', status: 'info' },
      { name: "Amex Reserved Tickets", src: ASPIRE_TERMS, kind: 'info', local: 'perk:12', status: 'info' },
      { name: "Annual Free Night Reward", src: ASPIRE_TERMS, kind: 'credit', local: 'benefit:fnr', status: 'mapped' },
      { name: "Cell Phone Protection", src: ASPIRE_PAGE, kind: 'info', local: 'perk:3', status: 'info' },
      { name: "Concierge", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: BOOKING },
      { name: "Destination Family", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: BOOKING },
      { name: "Dispute Resolution", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: ACCOUNT },
      { name: "Drive Off With Savings & Hilton Honors Bonus Points", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: BOOKING },
      { name: "Earn Hilton Honors Bonus Points: 14X Hilton portfolio", src: ASPIRE_TERMS, kind: 'info', local: 'earn:0', status: 'mapped' },
      { name: "Earn Hilton Honors Bonus Points: 7X scheduled airfare (airlines, amextravel.com, Amex Travel App)", src: ASPIRE_TERMS, kind: 'info', local: 'earn:1', status: 'mapped' },
      { name: "Earn Hilton Honors Bonus Points: 7X select major car rental companies", src: ASPIRE_TERMS, kind: 'info', local: 'earn:2', status: 'mapped' },
      { name: "Earn Hilton Honors Bonus Points: 7X U.S. restaurants", src: ASPIRE_TERMS, kind: 'info', local: 'earn:3', status: 'mapped' },
      { name: "3X other eligible purchases", src: ASPIRE_TERMS, kind: 'info', local: 'earn:4', status: 'mapped' },
      { name: "Free Night Reward ($30,000 and $60,000 eligible purchases in a calendar year)", src: ASPIRE_TERMS, kind: 'spend', local: 'perk:1', status: 'info' },
      { name: "Global Dining Access by Resy", src: ASPIRE_TERMS, kind: 'info', local: 'perk:15', status: 'info' },
      { name: "Hilton Honors Complimentary Diamond Status", src: ASPIRE_TERMS, kind: 'info', local: 'perk:0', status: 'info' },
      { name: "Hilton Honors Points", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: L("Points are governed by the Hilton Honors terms; redemption is covered by the Hilton points program, not this card.", "积分照 Hilton Honors 条款，怎么用写在希尔顿积分那一部分，不在这张卡。", "點數依 Hilton Honors 條款，怎麼用寫在希爾頓點數那一部分，不在這張卡。") },
      { name: "Hilton Honors Program & Copyright", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: DISCLOSURE },
      { name: "Hilton Honors Status", src: ASPIRE_TERMS, kind: 'info', local: 'perk:0', status: 'info' },
      { name: "Instant Card Number", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: ACCOUNT },
      { name: "Lowest Hotel Rates Guarantee", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: L("Claim-based refund of the difference for public hotel rates booked on AmexTravel.com or the Amex Travel App; not a periodic allowance.", "在 AmexTravel.com 或 Amex Travel App 订的公开房价，找到更低的可申请退差价；按申请办，不是定期额度。", "在 AmexTravel.com 或 Amex Travel App 訂的公開房價，找到更低的可申請退差價；依申請辦理，不是定期額度。") },
      { name: "National Car Rental Emerald Club Executive Status", src: ASPIRE_TERMS, kind: 'info', local: 'perk:2', status: 'info' },
      { name: "No Foreign Transaction Fees", src: ASPIRE_TERMS, kind: 'info', local: 'perk:4', status: 'info' },
      { name: "Pay It Plan It", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: L("Payment and installment feature with a fixed monthly plan fee; not a benefit allowance.", "还款、分期功能（分期每月收固定的计划费），不是福利额度。", "還款、分期功能（分期每月收固定的計畫費用），不是福利額度。") },
      { name: "Premium Global Assist Hotline", src: ASPIRE_TERMS, kind: 'info', local: 'perk:6', status: 'info' },
      { name: "Return Protection", src: ASPIRE_PAGE, kind: 'info', local: 'perk:14', status: 'info' },
      { name: "Seller of Travel", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: DISCLOSURE },
      { name: "Send & Split", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: ACCOUNT },
      { name: "Short-Term Rental Bookings with Airbnb", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: DISCLOSURE },
      { name: "Spending Limits", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: ACCOUNT },
      { name: "Trip Cancellation and Interruption Insurance", src: ASPIRE_PAGE, kind: 'info', local: 'perk:9', status: 'info' },
      { name: "Trip Delay Insurance", src: ASPIRE_PAGE, kind: 'info', local: 'perk:8', status: 'info' },
      { name: "Year-End Summary", src: ASPIRE_TERMS, kind: 'info', local: '', status: 'untracked', note: ACCOUNT },
      { name: "Baggage Insurance Plan", src: ASPIRE_PAGE, kind: 'info', local: 'perk:7', status: 'info' },
      { name: "Car Rental Loss and Damage Insurance", src: ASPIRE_PAGE, kind: 'info', local: 'perk:5', status: 'info' },
      { name: "Extended Warranty", src: ASPIRE_PAGE, kind: 'info', local: 'perk:11', status: 'info' },
      { name: "Purchase Protection", src: ASPIRE_PAGE, kind: 'info', local: 'perk:10', status: 'info' },
      { name: "Historical CLEAR+ $209 to $219 effective date", src: ASPIRE_TERMS, kind: 'unknown', local: '', status: 'unconfirmed', note: L("Current $219 verified; the official historical change date was not established. Review date is not an effective date.", "当前 $219 已核实；未查明官方历史调额日，不以核对日冒充生效日。", "目前 $219 已核實；未查明官方歷史調額日，不以核對日冒充生效日。") },
      { name: "Free Night Reward: first year and every renewal", src: ASPIRE_PAGE, kind: 'credit', local: 'benefit:fnr', status: 'mapped' },
      { name: "Full insurance policy guides and exclusions", src: ASPIRE_TERMS, kind: 'unknown', local: '', status: 'unconfirmed', note: L("Product-page summaries were re-read, including phone, trip-delay, cancellation, baggage, purchase and warranty limits. Full insurance, return-protection and assistance guides could not be opened; exclusions remain unconfirmed.", "已重读产品页的手机、延误、取消、行李、购物、保修限额简介；完整保险、退货保障及援助说明打不开，除外条件仍待核对。", "已重讀產品頁的手機、延誤、取消、行李、購物、保固限額簡介；完整保險、退貨保障及協助說明打不開，除外條件仍待核對。") },
      { name: "Diamond status enrollment wording", src: ASPIRE_TERMS, kind: 'unknown', local: 'perk:0', status: 'unconfirmed', note: L("Complimentary status and Basic Card Member eligibility verified. Prior enrollment wording is retained; the pages read this round do not resolve the enrollment process.", "已核实主卡人的免费钻石会籍；保留此前登记说明，本轮读到的页面没有明确登记流程。", "已核實主卡人的免費鑽石會籍；保留先前登錄說明，本輪讀到的頁面沒有明確登錄流程。") },
      { name: "7X select major car rental companies", src: ASPIRE_TERMS, kind: 'unknown', local: 'earn:2', status: 'unconfirmed', note: L("Direct-booking rule verified, but the linked rewards-info company list could not be opened.", "已核实须直接向指定租车公司预订，但 rewards-info 链接中的完整公司名单打不开。", "已核實須直接向指定租車公司訂車，但 rewards-info 連結中的完整公司名單打不開。") },
      { name: "Venue concessions continuation terms", src: ASPIRE_TERMS, kind: 'unknown', local: 'perk:16', status: 'unconfirmed', note: L("Current offer terms through December 31, 2026 were read; the separate enrollment page could not be opened to check subsequent terms.", "已读到截至 2026-12-31 的当前活动条款；独立登记页打不开，后续条款待确认。", "已讀到截至 2026-12-31 的目前活動條款；獨立登錄頁打不開，後續條款待確認。") },
      { name: "Venue concessions offer start date", src: ASPIRE_TERMS, kind: 'unknown', local: '', status: 'unconfirmed', note: L("End date and current offer verified; start date not established. Shown as information without generating past allowance periods.", "已核实当前条件及结束日期，起始日期未确认；只作说明，不生成过去的额度周期。", "已核實目前條件及結束日期，起始日期未確認；只作說明，不產生過去的額度週期。") },
  ] },
  'program:hilton': { at: '2026-12-07', items: [
      { name: "Hilton Honors", src: "https://www.hilton.com/en/hilton-honors/terms/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "24-month inactivity policy (including Giving Back donations)", src: "https://www.hilton.com/en/hilton-honors/terms/", kind: 'info', local: 'expiry', status: 'mapped' },
      { name: "Standard and Premium Room Rewards; no resort fees on all-points stays; elite 5th night free on standard all-points stays", src: "https://www.hilton.com/en/hilton-honors/terms/", kind: 'info', local: 'redeem:0', status: 'mapped' },
      { name: "Points & Money", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'info', local: 'redeem:1', status: 'mapped' },
      { name: "Amazon: 500 points = $1", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'info', local: 'redeem:2', status: 'mapped' },
      { name: "Partner-specific airline/rail conversion", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'info', local: 'redeem:3', status: 'mapped' },
      { name: "Experiences", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: 'redeem:4', status: 'mapped' },
      { name: "Lyft rides", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: 'redeem:5', status: 'mapped' },
      { name: "Alamo, National, Enterprise rental cars", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: 'redeem:6', status: 'mapped' },
      { name: "Pay with Points at digital checkout", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'info', local: 'redeem:7', status: 'mapped' },
      { name: "Donate your Points to charity", src: "https://www.hilton.com/en/p/hilton-honors/partners/", kind: 'info', local: 'redeem:8', status: 'mapped' },
      { name: "Hilton Honors Event Credits", src: "https://www.hilton.com/en/hilton-honors/terms/", kind: 'info', local: 'redeem:9', status: 'mapped' },
      { name: "Pool Points", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Gift Points", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Buy Points", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Transfer Points", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Meetings & Events", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Illustrative room reward points range", src: "https://www.hilton.com/en/hilton-honors/terms/", kind: 'unknown', local: 'redeem:0', status: 'unconfirmed', note: L("The prior illustrative range is retained. Current terms confirm dynamic pricing and the FAQ says rewards start at 5,000 points; no fixed upper limit was established in this review.", "保留此前的示例点数范围；现行条款确认动态定价，FAQ 写低至 5,000 点，本轮未查明固定上限。", "保留先前的示例點數範圍；現行條款確認動態定價，FAQ 寫低至 5,000 點，本輪未查明固定上限。") },
      { name: "Complete partner ratios and current inbound MR transfer quote", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'unknown', local: '', status: 'unconfirmed', note: L("Overview and exchange rules read; Hilton exchange and U.S. Amex transfer pages could not be opened. Complete partner ratios, inbound MR quote and dated transfer promotions remain unconfirmed.", "已读总览及转换规则；Hilton 转换页及美国 Amex 转点页打不开，各伙伴完整比例、MR 转入报价和有期限的转点活动仍待确认。", "已讀總覽及轉換規則；Hilton 轉換頁及美國 Amex 轉點頁打不開，各夥伴完整比例、MR 轉入報價和有期限的轉點活動仍待確認。") },
  ] },
  'issuer:amex': { at: '2026-12-07', items: [
      { name: "American Express", src: ASPIRE_TERMS, kind: 'info', local: 'name', status: 'mapped' },
      { name: "Welcome offer eligibility: having had the Card or prior versions, other factors, notice before processing", src: ASPIRE_TERMS, kind: 'info', local: 'rule:0', status: 'mapped' },
      { name: "Community application timing datapoints", src: ASPIRE_TERMS, kind: 'unknown', local: 'rule:1', status: 'unconfirmed', note: COMMUNITY },
      { name: "Community simultaneous card-count datapoints", src: ASPIRE_TERMS, kind: 'unknown', local: 'rule:2', status: 'unconfirmed', note: COMMUNITY },
  ] },
  'deposit:apple-savings': { at: '2026-12-06', items: [
      { name: "Savings", src: "https://learn.applecard.apple/savings", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://learn.applecard.apple/savings", kind: 'info', local: 'bank', status: 'mapped' },
      { name: "Public variable APY and conditions", src: "https://learn.applecard.apple/savings", kind: 'info', local: 'apy', status: 'mapped' },
  ] },
  'deposit:ally-savings': { at: '2026-12-06', items: [
      { name: "Ally Bank Savings Account", src: "https://www.ally.com/bank/online-savings-account/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://www.ally.com/bank/online-savings-account/", kind: 'info', local: 'bank', status: 'mapped' },
      { name: "Public variable APY and conditions", src: "https://www.ally.com/bank/online-savings-account/", kind: 'info', local: 'apy', status: 'mapped' },
  ] },
  'deposit:amex-rewards-checking': { at: '2026-12-06', items: [
      { name: "American Express Rewards Checking", src: "https://www.americanexpress.com/en-us/banking/checking-account/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://www.americanexpress.com/en-us/banking/checking-account/", kind: 'info', local: 'bank', status: 'mapped' },
      { name: "Public variable APY and conditions", src: "https://www.americanexpress.com/en-us/banking/checking-account/", kind: 'info', local: 'apy', status: 'mapped' },
  ] },
  'deposit:amex-savings': { at: '2026-12-06', items: [
      { name: "High Yield Savings Account", src: "https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/", kind: 'info', local: 'bank', status: 'mapped' },
      { name: "Public variable APY and conditions", src: "https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/", kind: 'info', local: 'apy', status: 'unconfirmed' },
  ] },
  'deposit:capone-360-savings': { at: '2026-12-06', items: [
      { name: "360 Performance Savings", src: "https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/", kind: 'info', local: 'bank', status: 'unconfirmed' },
      { name: "Public variable APY and conditions", src: "https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/", kind: 'info', local: 'apy', status: 'unconfirmed' },
  ] },
});
