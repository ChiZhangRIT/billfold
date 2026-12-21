// @ts-check
// 发卡行：名字是专有名词（不翻译）；color 是卡面、小方块没有资料时的颜色（近似，不用发卡行的标志）；
// rules：申卡规则（卡片页显示）。键只能加，不能改名、不能删（资料库的卡、用户没连资料库的卡的分组都靠它）。
// rules 每家两三条，只写常被引用的，每条标明是哪一种（kind）：terms 发卡行条款、官网说明里写的；notice 正式公告（换发卡行、收购）；
// exp 论坛、博客里的经验数据（发卡行没写，不是保证）；est 估算。会变的写「以条款为准」——申卡前看一眼用的，说得太死反而误事。
// 一条里条款和经验混在一起的拆成两条。只凭 2026 年 6 月以前的知识写，每周核对时一起看（docs/CATALOG.md「定期核对」）；
// sources：发卡行的官方出处（核对时补；没有就是还没核对过）。
import { L } from './l.js';

/** @typedef {import('./l.js').Text} Text */
/** aka：别的常见写法（Notion 里自己写的 Bank、卡名里的发卡行：BoA、US Bank……），认卡时和名字、短名一样当成发卡行的名字去掉 */
/** @typedef {'terms' | 'notice' | 'exp' | 'est'} RuleKind */
/** @typedef {{ kind: RuleKind, text: Text, src?: string }} Rule */
/** @typedef {{ name: string, short: string, aka?: readonly string[], color: string, rules: readonly Rule[], sources?: readonly string[] }} Issuer */

/** @type {Readonly<Record<string, Issuer>>} */
export const ISSUERS = Object.freeze({
  amex: {
    name: 'American Express', short: 'Amex', aka: ['AmEx'], color: '#1f6fbf',
    sources: ['https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/', 'https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false'],
    rules: [
      { kind: 'terms', text: L("Eligibility depends on the specific application offer. For example, the Aspire terms say having or having had that card (or a prior version) may make you ineligible, and other factors may count too (your Amex history, balance-transfer history, the number of credit cards you have opened and closed); Amex notifies you before processing so you can withdraw.",
        "资格以具体申请的 offer 条款为准：比如 Aspire 的条款写，现在或以前持有这张卡（或旧版）可能不符合奖励资格，也可能看别的因素（在 Amex 的持卡记录、余额转移记录、开过和关过的信用卡数量）；Amex 会在处理申请前提示，可以撤回。",
        "資格以具體申請的 offer 條款為準：例如 Aspire 的條款寫，現在或以前持有這張卡（或舊版）可能不符合獎勵資格，也可能看其他因素（在 Amex 的持卡紀錄、餘額代償紀錄、開過和關過的信用卡數量）；Amex 會在處理申請前提示，可以撤回。"), src: 'https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false' },
      { kind: 'exp', text: L("Credit cards: about 1 per 5 days and at most 2 per 90 days. Charge cards (Platinum, Gold, Green…) don't count.",
          '信用卡大约 5 天内最多一张、90 天内最多两张；Platinum、Gold、Green 这类签账卡（charge card）不算。',
          '信用卡大約 5 天內最多一張、90 天內最多兩張；Platinum、Gold、Green 這類簽帳卡（charge card）不算。') },
      { kind: 'exp', text: L('You can usually hold at most about 5 Amex credit cards at once; charge cards are counted separately.',
          '同时最多大约 5 张 Amex 信用卡；签账卡另算。',
          '同時最多大約 5 張 Amex 信用卡；簽帳卡另外算。') },
    ],
  },
  chase: {
    name: 'Chase', short: 'Chase', color: '#1a5fa8',
    rules: [
      { kind: 'exp', text: L("5/24: Chase usually declines you if you've opened 5 or more personal cards (any bank, authorized-user cards included) in the past 24 months. Most business cards don't add to the count, but you still need to be under 5/24 to get a Chase business card.",
          '5/24：过去 24 个月里（所有银行）新开了 5 张以上个人卡（AU 附属卡也算），Chase 一般会拒。大多数商业卡不计入，但申请 Chase 的商业卡本身也要在 5/24 以下。',
          '5/24：過去 24 個月內（所有銀行）新開了 5 張以上個人卡（附卡 AU 也算），Chase 通常會拒絕。大多數商務卡不計入，但申請 Chase 的商務卡本身也要在 5/24 以下。') },
      { kind: 'terms', text: L('Sapphire Preferred: this card is unavailable if you currently have the same card open. This is a product-specific application restriction, not a guarantee of approval for another Sapphire product.',
          'Sapphire Preferred：现在已持有同一款卡时不可申请。此为该产品的申请限制，不保证另一款 Sapphire 会获批。',
          'Sapphire Preferred：目前已持有同款卡片時不可申請。此為該產品的申請限制，不保證另一款 Sapphire 會核准。'), src: 'https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred' },
      { kind: 'exp', text: L("Some Freedom, Ink and co-branded cards have a 24-month repeat-bonus eligibility restriction; which cards it currently applies to is to be confirmed. Check each card’s official terms.",
        "部分 Freedom、Ink 和联名卡有 24 个月重复奖励资格限制；现在适用于哪些卡待确认，以各卡正式条款为准。",
        "部分 Freedom、Ink 和聯名卡有 24 個月重複獎勵資格限制；現在適用於哪些卡待確認，以各卡正式條款為準。") },
      { kind: 'terms', text: L('Chase allows cardmembers to hold Sapphire Preferred and Sapphire Reserve together following the 2025 Sapphire Reserve relaunch.',
        'Chase 确认，2025 年 Sapphire Reserve 改版后，持卡人可以同时持有 Sapphire Preferred 和 Sapphire Reserve。',
        'Chase 確認，2025 年 Sapphire Reserve 改版後，持卡人可以同時持有 Sapphire Preferred 和 Sapphire Reserve。'), src: 'https://www.chase.com/personal/credit-cards/education/chase-cards/upgrading-to-sapphire-reserve-from-sapphire-preferred' },
      { kind: 'exp', text: L('The application reportedly shows an eligibility pop-up (to be confirmed).',
        '据经验，申请时会弹窗提示资格（待确认）。',
        '據經驗，申請時會跳出資格提示視窗（待確認）。') },
      { kind: 'terms', text: L('To upgrade Sapphire Preferred to Sapphire Reserve, cardmembers must have held Preferred for at least one year and need a credit limit of at least $10,000.',
        'Sapphire Preferred 升级为 Sapphire Reserve，须已持有 Preferred 至少一年，且信用额度至少为 $10,000。',
        'Sapphire Preferred 升級為 Sapphire Reserve，須已持有 Preferred 至少一年，且信用額度至少為 $10,000。'), src: 'https://www.chase.com/personal/credit-cards/education/chase-cards/upgrading-to-sapphire-reserve-from-sapphire-preferred' },
    ],
    sources: ['https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred', 'https://www.chase.com/personal/credit-cards/education/chase-cards/upgrading-to-sapphire-reserve-from-sapphire-preferred'],
  },
  citi: {
    name: 'Citi', short: 'Citi', aka: ['Citibank'], color: '#0b5fa5',
    sources: ['https://www.citi.com/credit-cards/citi-double-cash-credit-card'],
    rules: [
      { kind: 'exp', text: L('8/65: at most 1 Citi card per 8 days and 2 per 65 days (personal); business cards about 1 per 95 days.',
          '8/65：个人卡 8 天内最多一张、65 天内最多两张；商业卡大约 95 天一张。',
          '8/65：個人卡 8 天內最多一張、65 天內最多兩張；商務卡大約 95 天一張。') },
      { kind: 'terms', text: L('Eligibility is product-specific. Double Cash excludes a new-account bonus if one was received on Double Cash in the last 48 months, or on another card converted into Double Cash within that period. Check each product’s terms.',
          '资格按产品区分：Double Cash 排除过去 48 个月拿过该卡奖励，或将同期拿过奖励的其他卡转成 Double Cash 的情况；以各产品条款为准。',
          '資格依產品區分：Double Cash 排除過去 48 個月拿過該卡獎勵，或將同期拿過獎勵的其他卡轉成 Double Cash 的情況；依各產品條款為準。'), src: 'https://www.citi.com/credit-cards/citi-double-cash-credit-card' },
      { kind: 'exp', text: L('Sensitive to recent hard inquiries: by experience, more than about 6 in 6 months often means a decline.',
          '对最近的硬查（hard pull）比较敏感：经验上 6 个月内超过 6 个容易被拒。',
          '對最近的硬查詢（hard pull）比較敏感：經驗上 6 個月內超過 6 次容易被拒。') },
    ],
  },
  capone: {
    name: 'Capital One', short: 'Capital One', aka: ['Cap One', 'CapOne'], color: '#0d3b5c',
    rules: [
      { kind: 'exp', text: L('Usually approves at most 1 personal card every 6 months.', '一般 6 个月最多批一张个人卡。', '通常 6 個月最多核一張個人卡。') },
      { kind: 'exp', text: L('Applications pull all three credit bureaus (Experian, Equifax, TransUnion).',
          '申请时三家征信局（Experian、Equifax、TransUnion）都查。',
          '申請時三家信用報告機構（Experian、Equifax、TransUnion）都會查。') },
      { kind: 'terms', text: L("The pre-approval check on its website is a soft pull that doesn't affect your score; try it first.",
          '官网的预先批准（pre-approval）只是软查，不影响信用分，可以先试试。',
          '官網的預先核准（pre-approval）只是軟查詢，不影響信用分數，可以先試試。') },
    ],
  },
  boa: {
    name: 'Bank of America', short: 'BoA', aka: ['BofA', 'BOA', 'B of A'], color: '#0b2c6b',
    sources: ['https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/'],
    rules: [
      { kind: 'exp', text: L('2/3/4: at most 2 new BoA cards in 2 months, 3 in 12 months and 4 in 24 months.',
          '2/3/4：2 个月内最多 2 张、12 个月内最多 3 张、24 个月内最多 4 张 BoA 新卡。',
          '2/3/4：2 個月內最多 2 張、12 個月內最多 3 張、24 個月內最多 4 張 BoA 新卡。') },
      { kind: 'exp', text: L('7/12: 7 or more new cards (any bank) in the past 12 months usually means a decline; without a BoA deposit account it may be stricter (by experience, 3/12).',
          '7/12：过去 12 个月（所有银行）新开 7 张以上一般会拒；没有 BoA 存款账户的可能更严（经验上 3/12）。',
          '7/12：過去 12 個月（所有銀行）新開 7 張以上通常會拒絕；沒有 BoA 存款帳戶的可能更嚴（經驗上 3/12）。') },
      { kind: 'terms', text: L('No bonus if you have had the same card in the past 24 months (check the terms).',
          '24 个月内有过同一张卡就不给开卡奖励（以条款为准）。',
          '24 個月內有過同一張卡就不給首刷禮（以條款為準）。') },
    ],
  },
  wf: {
    name: 'Wells Fargo', short: 'Wells Fargo', aka: ['WF'], color: '#c8102e',
    sources: ['https://creditcards.wellsfargo.com/autograph-visa-credit-card/'],
    rules: [
      { kind: 'terms', text: L('The Autograph application terms say you may not qualify for an additional Wells Fargo-branded consumer card if you opened one within the last 4 months.',
          'Autograph 申请条款：过去 4 个月开过 Wells Fargo 品牌个人信用卡的，可能不符合再申请资格。',
          'Autograph 申請條款：過去 4 個月辦過 Wells Fargo 品牌個人信用卡的，可能不符合再次申請資格。'), src: 'https://creditcards.wellsfargo.com/autograph-visa-credit-card/' },
      { kind: 'terms', text: L('Autograph introductory-rate, fee or rewards-offer eligibility may exclude applicants who currently hold the same product or opened it within the last 48 months, even if closed with a zero balance. Check the specific product terms.',
          'Autograph 的优惠利率、费用或奖励资格可能不适用于现持同款产品，或过去 48 个月开过同款产品的人，即使已关卡且余额为零；以具体产品条款为准。',
          'Autograph 的優惠利率、費用或獎勵資格可能不適用於目前持有同款產品，或過去 48 個月辦過同款產品的人，即使已停卡且餘額為零；依具體產品條款為準。'), src: 'https://creditcards.wellsfargo.com/autograph-visa-credit-card/' },
    ],
  },

  usbank: {
    name: 'U.S. Bank', short: 'U.S. Bank', aka: ['US Bank', 'USBank', 'USB'], color: '#1c3f94',
    rules: [
      { kind: 'exp', text: L('Very sensitive to recently opened accounts: by experience, more than 2–3 new cards in the past 12 months often means a decline.',
          '对最近新开的户很敏感：经验上 12 个月内新开超过 2–3 张卡容易被拒。',
          '對最近新開的帳戶很敏感：經驗上 12 個月內新開超過 2–3 張卡容易被拒。') },
      { kind: 'exp', text: L('Being an existing customer (a U.S. Bank checking or savings account) makes approval easier.',
          '已经是 U.S. Bank 的客户（有存款账户）比较容易批。',
          '已經是 U.S. Bank 的客戶（有存款帳戶）比較容易核卡。') },
    ],
  },
  discover: {
    name: 'Discover', short: 'Discover', color: '#e8590c',
    rules: [
      { kind: 'terms', text: L('First-year Cashback Match: at the end of the first year, Discover matches all the cash back a new cardmember earned (check the terms).',
          '第一年返现翻倍（Cashback Match）：新卡第一年攒的返现，满一年时 Discover 再给一样多（以条款为准）。',
          '第一年現金回饋加倍（Cashback Match）：新卡第一年累積的現金回饋，滿一年時 Discover 再給一樣多（以條款為準）。') },
      { kind: 'exp', text: L('By experience, you can hold at most 2 Discover cards.', '经验上一个人最多两张 Discover 卡。', '經驗上一個人最多兩張 Discover 卡。') },
      { kind: 'notice', text: L('Capital One completed its purchase of Discover in 2025; cards work as usual, but products and rules may change.',
          '2025 年 Capital One 完成收购 Discover，卡照常用，以后产品和规则可能会变。',
          '2025 年 Capital One 完成收購 Discover，卡照常用，之後產品和規則可能會變。') },
    ],
  },
  apple: {
    // 名字是品牌（Apple）；发卡银行在资料库的卡上（bank、transitions）。以前的名字「Apple / Goldman Sachs」留在 aka 里（认 Notion 的写法）
    name: 'Apple', short: 'Apple', aka: ['Goldman Sachs', 'Apple / Goldman Sachs'], color: '#3a3a3c',
    sources: ['https://support.apple.com/en-us/104952', 'https://www.apple.com/newsroom/2026/01/chase-to-become-new-issuer-of-apple-card/', 'https://learn.applecard.apple/transition'],
    rules: [
      { kind: 'terms', text: L("Apply in the Wallet app on iPhone (iPad and the web work too; the device region must be the U.S.). You see whether you're approved, and your limit and rate, without affecting your credit score; the hard inquiry happens only if you accept.",
          '在 iPhone 的钱包 App 里申请（iPad、网页也行，设备的地区要设成美国）；先看批不批、额度和利率都不影响信用分，接受了才硬查。',
          '在 iPhone 的「錢包」App 裡申請（iPad、網頁也可以，裝置的地區要設成美國）；先看核不核卡、額度和利率都不影響信用分數，接受了才硬查詢。') },
      { kind: 'notice', text: L("Apple and Chase officially announced on January 7, 2026 (Apple Newsroom) that Chase will become the new Apple Card issuer, with the transition expected in about 24 months. Goldman Sachs Bank USA is still the issuer until then; the card keeps working as usual, so follow Apple's notices for details.",
          '2026 年 1 月 7 日 Apple 和 Chase 正式宣布（Apple Newsroom）：Chase 将成为 Apple Card 的新发卡行，预计过渡大约 24 个月。在那以前发卡行仍是 Goldman Sachs Bank USA，卡照常用，具体安排以 Apple 的通知为准。',
          '2026 年 1 月 7 日 Apple 和 Chase 正式宣布（Apple Newsroom）：Chase 將成為 Apple Card 的新發卡銀行，預計過渡大約 24 個月。在那之前發卡銀行仍是 Goldman Sachs Bank USA，卡照常用，詳細安排以 Apple 的通知為準。'), src: 'https://www.apple.com/newsroom/2026/01/chase-to-become-new-issuer-of-apple-card/' },
    ],
  },
  barclays: {
    name: 'Barclays', short: 'Barclays', color: '#0b8fc7',
    rules: [
      { kind: 'exp', text: L('6/24 (by experience): 6 or more new cards (any bank) in the past 24 months often means a decline.',
          '6/24（经验）：过去 24 个月（所有银行）新开 6 张以上容易被拒。',
          '6/24（經驗）：過去 24 個月（所有銀行）新開 6 張以上容易被拒。') },
      { kind: 'terms', text: L("Bonus eligibility depends on whether you've had the same card before (check each card's terms).",
        '开卡奖励看以前有没有过这张卡（以各卡条款为准）。',
        '首刷禮看以前有沒有過這張卡（以各卡條款為準）。') },
      { kind: 'exp', text: L('Barclays often asks to verify identity or income; after a decline, a reconsideration call can help.',
        'Barclays 常要求核实身份或收入；被拒了可以打电话 Recon。',
        'Barclays 常要求核實身分或收入；被拒了可以打電話 Recon。') },
    ],
  },
  synchrony: {
    name: 'Synchrony', short: 'Synchrony', color: '#4a4f57',
    rules: [
      { kind: 'terms', text: L("Many store-card financing offers are deferred interest: if the balance isn't paid off by the end of the promotion, interest for the whole period is charged.",
          '很多商店卡的免息分期是递延利息（deferred interest）：到期前没还清，会把整个期间的利息一次补收。',
          '很多商店卡的免息分期是遞延利息（deferred interest）：到期前沒還清，會把整段期間的利息一次補收。') },
      { kind: 'terms', text: L("Many cards offer a prequalification check on Synchrony's site (soft pull) before you apply.",
          '很多卡可以先在 Synchrony 网站上查预先资格（prequalify，软查），再决定申不申请。',
          '很多卡可以先在 Synchrony 網站上查預先資格（prequalify，軟查詢），再決定要不要申請。') },
    ],
  },
  bilt: {
    name: 'Bilt', short: 'Bilt', color: '#1c1c1e',
    rules: [
      { kind: 'notice', text: L('From 2026 Bilt cards are issued by Cardless (formerly Wells Fargo) and the old Bilt Mastercard is being replaced; check the Bilt app for application rules (to be confirmed).',
          '2026 年起 Bilt 的卡改由 Cardless 发卡（以前是 Wells Fargo），旧的 Bilt Mastercard 会换成新卡；申请条件以 Bilt App 为准（待确认）。',
          '2026 年起 Bilt 的卡改由 Cardless 發卡（以前是 Wells Fargo），舊的 Bilt Mastercard 會換成新卡；申請條件以 Bilt App 為準（待確認）。') },
      { kind: 'terms', text: L("Paying rent with the card has no fee, but earning points on it comes with conditions: the old card required 5 transactions per statement period; the new cards' rules differ (to be confirmed).",
          '用卡付房租不收手续费，但要满足条件才给点：旧卡是每个账单周期至少刷 5 笔；新卡的规则不一样（待确认）。',
          '用卡付房租不收手續費，但要符合條件才給點數：舊卡是每個帳單週期至少刷 5 筆；新卡的規則不一樣（待確認）。') },
    ],
  },
});
