// @ts-check
// 「用哪张卡」能直接查的商家。商家的 key、买法的 key 都固定（地址 ?m= / ?ch= 和核对记录的 channel:<买法> 记着它），
// 不改不删，要换说法改 label，要分得更细另加一种。只写官方正文确认过的（docs/research/merchant-product-evidence-2026-12-10.md、
// merchant-channels-evidence-2026-12-10.md），
// 没确认的照实标出来（catSure: false、pending 写清楚），不为了搜得全编数据。
// 每家：
//   name 官方名字（专有名词，不翻译）；aliases 搜索认的叫法（英文、中文简繁都写；大小写、全角半角、空格不管）；region 只适用于哪个国家 / 地区
//   channels 几种买法（门店、网站、加油站、别的商家……），每种：
//     cat 按哪个通用类别和别的卡比（CATEGORIES 的键）；catSure false = 只是建议（实际入账的类别以发卡行收到的商户类别为准），页面说一句；
//     accept 只收这几种卡组织的信用卡（不写 = 不限制）：先看刷不刷得了，再算奖励；Apple Pay 不改变底层的卡组织；
//     none: true = 这种买法这里不比较（第三方平台下单、在别的商家买 Apple 的产品），note 说为什么；
//     paths 另外按哪个类别比、只对哪几张卡（products）：basis 是依据——named 官方点名（Cash+ 的示例商家把 Apple Store 列为电子产品店）、
//       derived 按发卡行的通用定义推导（BoA 的网购：网站、App 下单付款）；一家银行的分类只给它自己的卡，不套给别的卡
//       （别的卡那一类更划算的页面另写一句「如果按那一类入账」，不排名）。products 空的只是「可能算这一类」，没有哪张卡确认；src 出处
//     unsure: true = 不确定是哪种买法（Apple 的 direct：旧地址也认）：只按 cat 算，别的买法更划算的另写一句；
//     aliases 搜这几个字就是这种买法（「Apple Music」「Costco.com」）：搜到了直接看这一种
//   rules 商家专属的规则：product 资料库的卡；channels 哪几种买法；rate 倍数 / 百分之几；need 资格（prime: true 要有符合条件的 Prime 会员，false 没有时的那一档）；
//     from / until 起止（写了才有）；key + limit + cap 结构化的上限（和攒点规则一样）；note 给人看的一句（排除项写在这里）；src 出处
//   ownCats 以这家命名的类别（「Costco」「Apple」）：持有的卡在这几类有攒点规则，这家就和持有的产品有关（定期核对按持有范围排它）；
//     通用的类别（超市）不算，不然一家超市连着十几张卡
//   pending 待联网确认的（on：'channel:<买法>'、'rule:<序号>'、'accept'；text 一句话）：页面只在默认收起的「资料来源与核对详情」里列，核对的简报里也有；
//     核对过程（哪一页没打开）写在这里，不写进 note——note 只写会影响怎么用的限制、资格、类别不确定
//   sources 这一家的规则、受理方式的出处；seen 哪天查阅的。核对结果记在 src/data/checks.js 的 SHARED_CHECKS（'merchant:<key>'）
// 资格、付款方式不知道的不当成满足：页面问一句（只在会影响结果时问）。商店卡（资料库的 store）只在它自己那一家出现。
import { L } from './l.js';

/** @typedef {import('./l.js').Text} Text */
/**
 * @typedef {{ cat: string, products: readonly string[], basis?: 'named' | 'derived', src?: readonly string[] }} MerchantPath
 * @typedef {{ key: string, label: Text, cat?: string, catSure?: boolean, accept?: readonly ('visa' | 'mastercard' | 'amex' | 'discover')[], none?: boolean, note?: Text,
 *   paths?: readonly MerchantPath[], unsure?: boolean, aliases?: readonly string[] }} MerchantChannel
 * @typedef {{ product: string, channels: readonly string[], rate: number, need?: { prime?: boolean }, from?: string, until?: string,
 *   key?: string, limit?: import('./catalog.js').EarnLimit, cap?: Text, note?: Text, src?: readonly string[] }} MerchantRule
 * @typedef {{ key: string, name: string, aliases: readonly string[], region: string, channels: readonly MerchantChannel[], rules: readonly MerchantRule[],
 *   ownCats?: readonly string[], pending?: readonly { on: string, text: Text }[], note?: Text, sources: readonly string[], seen: string }} Merchant
 */

const PRIME_VISA = 'https://creditcards.chase.com/cash-back-credit-cards/amazon-prime-rewards';
const COSTCO_PAY = 'https://customerservice.costco.com/app/answers/answer_view/a_id/719/~/what-payment-methods-are-accepted-at-costco%3F';
const COSTCO_ONLINE_PAY = 'https://www.costco.com/f/-/online-payment-methods';
/** BoA 个人版 Customized Cash 的类别说明（网购的定义、家装和家居用品的示例商家）：只用于这张个人卡，不套给商业版、别的银行 */
const BOA_CATS = 'https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/cash-back-category-choices/';
/** U.S. Bank Cash+ 的示例商家（只是示例，入账类别以商家分类为准） */
const CASHPLUS = 'https://cashplus.usbank.com/cash-plus/samplemerchants';
/** Amex 现行类别正文：2026-12-11 直接读取原始 HTML 成功；网页提取服务失败不等于官网正文不存在 */
const AMEX_RETAIL = 'https://www.americanexpress.com/us/rewards-info/retail.htm';
/** Amex Blue Cash Everyday 的公开协议（2025-10-08 版，不是当日完整条款）：网购奖励不含服务这类非零售交易 */
const BCE_AGREEMENT = 'https://www.americanexpress.com/content/dam/amex/en-us/company/legal/cardmember-agreements/public-site-adhoc-2025-10-08/cps-lending/blue-cash-everyday-10-08-2025.pdf';
const TARGET_PAY = 'https://www.target.com/help/articles/payment-options/accepted-payment-options';
const CHASE_GROCERY = 'https://www.chase.com/personal/credit-cards/education/rewards-benefits/sapphire-preferred-online-grocery-benefit';
const CHASE_CATEGORIES = 'https://www.chase.com/personal/credit-cards/rewards-category-faq';
const SAFEWAY_PAY = 'https://www.safeway.com/faq/online-shopping.html';
const MICHAELS_TERMS = 'https://www.michaels.com/terms-and-conditions';
const MICHAELS_CHECKOUT = 'https://www.michaels.com/checkout';
/** 按现行类别定义推导；服务、门店付款、第三方分期不沿用普通商品网购。仅给 BCE，不套给其他 Amex 卡。 */
const ONLINE_RETAIL_PATHS = [
  { cat: 'online', products: ['boa-customized-cash'], basis: /** @type {const} */ ('derived'), src: [BOA_CATS] },
  { cat: 'online', products: ['amex-blue-cash-everyday'], basis: /** @type {const} */ ('derived'), src: [AMEX_RETAIL] },
];

/** @type {readonly Merchant[]} */
export const MERCHANTS = Object.freeze([
  {
    key: 'safeway', name: 'Safeway', region: 'US',
    aliases: ['Safeway', 'Safeway.com', 'Safeway 超市', '西夫韦', '西夫韋'],
    channels: [
      { key: 'store', label: L('U.S. grocery store', '美国门店买菜', '美國門市買菜'), cat: 'groceries', catSure: false,
        accept: ['visa', 'mastercard', 'amex', 'discover'],
        note: L('Ordinary groceries bought directly from Safeway; compared as groceries, subject to the issuer’s merchant classification. Apple Pay is accepted. Fuel, pharmacy and gift cards are separate.',
          '限直接向 Safeway 购买的普通食品及日用品，按超市比较，实际入账以发卡行商户分类为准。支持 Apple Pay；加油、药房和礼品卡另算。',
          '限直接向 Safeway 購買的一般食品及日用品，依超市比較，實際入帳依發卡機構商戶分類為準。支援 Apple Pay；加油、藥局和禮品卡另計。') },
      { key: 'online', label: L('Safeway.com or app: groceries paid online', '官网、App 买菜（在线付款）', '官網、App 買菜（線上付款）'), cat: 'groceries', catSure: false,
        accept: ['visa', 'mastercard', 'amex', 'discover'], aliases: ['Safeway.com'],
        paths: [{ cat: 'onlineGrocery', products: ['chase-sapphire-preferred'], basis: 'derived', src: [CHASE_CATEGORIES, CHASE_GROCERY] },
          { cat: 'online', products: [] }],
        note: L('Groceries ordered and paid directly on Safeway.com or its app for pickup or delivery. Preferred online-grocery treatment follows Chase’s category definition, not a named Safeway guarantee. Apple Pay is accepted; do not apply an online-retail bonus just because the order is online.',
          '限 Safeway 官网或 App 下单并在线付款的买菜自取、配送。Preferred 的在线超市按 Chase 类别定义推导，未点名保证 Safeway；支持 Apple Pay。不因在线下单就套用网上零售加成。',
          '限 Safeway 官網或 App 下單並線上付款的買菜自取、配送。Preferred 的網路超市依 Chase 類別定義推導，未點名保證 Safeway；支援 Apple Pay。不因線上下單就套用網路零售加碼。') },
      { key: 'fuel', label: L('Safeway fuel station', 'Safeway 加油站', 'Safeway 加油站'), none: true,
        note: L('Fuel is separate from groceries. The complete station payment and issuer-category policies have not been checked, so it is not compared here yet.',
          '加油不按超市算；加油站完整付款及发卡行分类政策尚未核实，暂不在这里比较。',
          '加油不依超市計算；加油站完整付款及發卡機構分類政策尚未核實，暫不在這裡比較。') },
      { key: 'thirdParty', label: L('Ordered on another platform', '第三方平台下单', '第三方平台下單'), none: true,
        note: L('Orders placed on Instacart, DoorDash or another platform follow that platform’s payment and category rules; they do not automatically inherit direct Safeway rewards.',
          '在 Instacart、DoorDash 等平台下单，按该平台付款和分类规则，不自动继承直接向 Safeway 买菜的奖励。',
          '在 Instacart、DoorDash 等平台下單，依該平台付款與分類規則，不自動沿用直接向 Safeway 買菜的回饋。') },
      { key: 'special', label: L('Pharmacy, gift cards or other services', '药房、礼品卡及其他服务', '藥局、禮品卡及其他服務'), none: true,
        note: L('These purchases are not compared as ordinary groceries or online groceries; the applicable card terms and transaction classification must be checked separately.',
          '这些交易不按普通买菜或在线超市比较，须另看对应卡的条款和交易分类。',
          '這些交易不依一般買菜或網路超市比較，須另看對應卡片的條款和交易分類。') },
    ],
    rules: [],
    pending: [
      { on: 'channel:store', text: L('Issuer-specific Safeway classifications are not individually confirmed; groceries are a suggested comparison category, not a guaranteed merchant code.',
        '尚未逐家确认发卡行对 Safeway 的分类；超市仅为建议比较类别，不保证商户代码。',
        '尚未逐家確認發卡機構對 Safeway 的分類；超市僅為建議比較類別，不保證商戶代碼。') },
      { on: 'channel:online', text: L('Preferred uses Chase’s general online-grocery definition. Other issuer online-shopping classifications remain unconfirmed; no Amex online-retail bonus is assumed for grocery orders.',
        'Preferred 按 Chase 通用在线超市定义推导；其他发卡行网购分类仍待确认，不为买菜订单预设 Amex 网上零售加成。',
        'Preferred 依 Chase 通用網路超市定義推導；其他發卡機構網購分類仍待確認，不為買菜訂單預設 Amex 網路零售加碼。') },
      { on: 'channel:fuel', text: L('Fuel-station card-network acceptance and card-specific reward classifications remain unconfirmed.',
        '加油站受理的卡组织及各卡奖励分类仍待确认。', '加油站受理的發卡組織及各卡回饋分類仍待確認。') },
    ],
    sources: [SAFEWAY_PAY, AMEX_RETAIL, CHASE_CATEGORIES, CHASE_GROCERY], seen: '2026-12-23',
  },
  {
    key: 'whole-foods', name: 'Whole Foods Market', region: 'US',
    aliases: ['Whole Foods', 'Whole Foods Market', 'WFM', 'Wholefoods', '全食', '全食超市', '全食市场', '全食市場'],
    channels: [
      { key: 'store', label: L('U.S. store', '美国门店', '美國門市'), cat: 'groceries', catSure: false,
        paths: [{ cat: 'groceries', products: ['amex-gold', 'amex-blue-cash-everyday', 'amex-blue-cash-preferred', 'amex-delta-gold', 'amex-delta-platinum', 'amex-hilton-honors', 'amex-hilton-surpass', 'amex-marriott-bevy'], basis: 'named', src: [AMEX_RETAIL] }],
        note: L('Compared with other cards as groceries; the category posted is the merchant code the issuer receives.',
          '和别的卡按「超市」类别比；实际入账的类别以发卡行收到的商户类别为准。',
          '和別的卡依「超市」類別比較；實際入帳的類別以發卡機構收到的商戶類別為準。') },
      { key: 'thirdParty', label: L('Through a third-party app', '第三方平台下单', '第三方平台下單'), none: true,
        note: L("Orders placed through third-party delivery or shopping apps follow that platform's merchant category and don't get the rewards for buying directly from Whole Foods, so they aren't compared here.",
          '通过第三方外送、代购平台下单：按那个平台的商户类别算，不继承直接向 Whole Foods 买的奖励，这里不比较。',
          '透過第三方外送、代購平台下單：依那個平台的商戶類別計算，不繼承直接向 Whole Foods 購買的回饋，這裡不比較。') },
    ],
    rules: [
      { product: 'chase-amazon-prime', channels: ['store'], rate: 5, need: { prime: true },
        note: L('Eligible purchases at U.S. Whole Foods Market with an eligible Prime membership. Excludes orders through third parties, some gift cards and events, and third-party merchants inside the store; Amazon Pay is not the same thing.',
          '有符合条件的 Prime 会员，在美国 Whole Foods Market 的合格消费。第三方下单、部分礼品卡和活动、店里的第三方商户不算；Amazon Pay 不是同一回事。',
          '有符合條件的 Prime 會員，在美國 Whole Foods Market 的合格消費。第三方下單、部分禮品卡和活動、店內的第三方商戶不算；Amazon Pay 不是同一回事。'),
        src: [PRIME_VISA] },
      { product: 'chase-amazon-prime', channels: ['store'], rate: 3, need: { prime: false },
        note: L('Without an eligible Prime membership', '没有符合条件的 Prime 会员', '沒有符合條件的 Prime 會員'), src: [PRIME_VISA] },
    ],
    pending: [
      { on: 'channel:store', text: L('Amex names Whole Foods as a U.S. supermarket; classifications for other issuers and the complete payment policy remain to be confirmed.',
        'Amex 点名 Whole Foods 为美国超市；其他发卡行的分类及完整付款政策仍待确认。', 'Amex 點名 Whole Foods 為美國超市；其他發卡機構的分類及完整付款政策仍待確認。') },
      { on: 'channel:store', text: L('The current Amex category page could not be read; its alternate entry and Whole Foods payment FAQs were also unavailable. Existing classification is retained pending confirmation.',
        '本轮未读到 Amex 当前类别页，备用入口和 Whole Foods 付款常见问题也不可读；保留原分类，待确认。',
        '本輪未讀到 Amex 目前類別頁，備用入口和 Whole Foods 付款常見問題也無法讀取；保留原分類，待確認。') },
      { on: 'accept', text: L('The complete card-network acceptance list for each purchase channel remains unconfirmed.', '各买法接受的完整信用卡组织清单仍待确认。', '各購買方式接受的完整信用卡組織清單仍待確認。') },
      { on: 'rule:0', text: L('The rewards agreement also covers wholefoodsmarket.com; the direct website channel and its payment/category details are not yet represented here. Multiple Amazon accounts may require confirming and selecting the card on the eligible Prime account to earn 5%.',
        '奖励协议也覆盖 wholefoodsmarket.com；这里尚未列出直接网站买法及其付款、类别细节。使用多个 Amazon 账户时，可能须在合格 Prime 账户确认并选择该卡才能获得 5%。',
        '回饋協議也涵蓋 wholefoodsmarket.com；這裡尚未列出直接網站購買方式及其付款、類別細節。使用多個 Amazon 帳戶時，可能須在合格 Prime 帳戶確認並選擇該卡才能獲得 5%。') },
    ],
    sources: [PRIME_VISA, AMEX_RETAIL, 'https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0441_0510_Web.pdf?CID=PAID', 'https://www.wholefoodsmarket.com/customer-service'], seen: '2026-12-20',
  },
  {
    key: 'costco', name: 'Costco', region: 'US',
    aliases: ['Costco', 'Costco Wholesale', 'Costco.com', 'Costco gas', '好市多', '开市客', '開市客', '好事多', '好市多加油'],
    channels: [
      { key: 'warehouse', label: L('U.S. warehouse', '美国门店', '美國賣場'), cat: 'costco', catSure: false, accept: ['visa'],
        note: L("Other cards are compared under their warehouse-club rates; the category posted is the merchant code the issuer receives.", '别的卡按「会员店」的倍数比；实际入账的类别以发卡行收到的商户类别为准。', '別的卡依「會員店」的倍數比較；實際入帳的類別以發卡機構收到的商戶類別為準。') },
      { key: 'online', label: L('Costco.com', 'Costco.com 网站', 'Costco.com 網站'), cat: 'costco', catSure: false, accept: ['visa', 'mastercard'], aliases: ['Costco.com'],
        paths: [{ cat: 'online', products: ['boa-customized-cash'], basis: 'derived', src: [BOA_CATS] }],
        note: L('Ordinary product orders only; where both online shopping and warehouse club apply, the higher one counts, not both. The category posted is up to what the issuer receives.',
          '只算普通商品订单；网购和会员店都算的取高的一条、不相加，入账类别以发卡行收到的商户信息为准。', '只算一般商品訂單；網購和會員店都算的取高的一條、不相加，入帳類別以發卡機構收到的商戶資訊為準。') },
      { key: 'gas', label: L('Costco gas station', 'Costco 加油站', 'Costco 加油站'), cat: 'costcoGas', catSure: false, accept: ['visa'], aliases: ['Costco gas', '好市多加油'] },
    ],
    rules: [],
    ownCats: ['costco', 'costcoGas'],
    pending: [
      { on: 'channel:online', text: L("Customized Cash's online shopping is derived from Bank of America's general definition (ordered and paid on the website or app, as reported by the merchant); Costco.com is not named. Other issuers are not confirmed. Costco Travel, same-day delivery, membership fees and Shop Cards are not covered.",
        'Customized Cash 的网购是按 BoA 的通用定义推导的（网站、App 下单付款，以商家报送的信息为准），官网没点名 Costco.com；别的发卡行没确认。Costco Travel、当日配送、会费、Shop Card 不在这里。',
        'Customized Cash 的網購是依 BoA 的通用定義推導的（網站、App 下單付款，以商家回報的資訊為準），官網沒點名 Costco.com；其他發卡機構沒確認。Costco Travel、當日配送、會費、Shop Card 不在這裡。') },
      { on: 'accept', text: L("Rechecked December 25, 2026: Citi's payment guide lists Apple Pay for Costco.com, while Costco's payment FAQ and online payment page do not specify it. Website wallet support remains unconfirmed; a wallet does not change the card network.",
        '2026-12-25 重查：Citi 付款说明列有 Costco.com 的 Apple Pay，Costco 付款常见问题和线上付款方式页却未说明；网站钱包支持仍待确认，钱包不改变卡组织。', '2026-12-25 重查：Citi 付款說明列有 Costco.com 的 Apple Pay，Costco 付款常見問題和線上付款方式頁卻未說明；網站錢包支援仍待確認，錢包不改變發卡組織。') },
    ],
    note: L('U.S. Costco only, credit cards only: warehouses and gas stations take Visa; Costco.com takes Visa and Mastercard. Debit cards and other payment methods are not covered, and other countries differ.',
      '只适用于美国 Costco、只看信用卡：门店、加油站收 Visa；Costco.com 收 Visa 和 Mastercard。借记卡和别的付款方式不在这里，别的国家另算。',
      '只適用於美國 Costco、只看信用卡：賣場、加油站收 Visa；Costco.com 收 Visa 和 Mastercard。簽帳金融卡和其他付款方式不在這裡，其他國家另計。'),
    sources: [COSTCO_PAY, COSTCO_ONLINE_PAY, 'https://www.citi.com/credit-cards/costco-anywhere-visa-card', BOA_CATS, 'https://www.citi.com/credit-cards/understanding-credit-cards/what-credit-cards-does-costco-accept'], seen: '2026-12-25',
  },
  {
    key: 'apple', name: 'Apple', region: 'US',
    aliases: ['Apple', 'Apple Store', 'apple.com', 'App Store', 'iTunes', 'iCloud', 'Apple Music', '苹果', '蘋果', '苹果店', '蘋果店', '苹果官网', '蘋果官網', '苹果商店'],
    channels: [
      // 不确定是哪种（旧地址 ?ch=direct 也是它）：保守的算，不当成已经确定的网上买硬件
      { key: 'direct', label: L('Not sure which', '不确定哪种', '不確定哪種'), cat: 'apple', catSure: false, unsure: true,
        note: L('Not split by how you buy: only the Apple category and base rates count. Pick one above for a closer comparison.',
          '没分是哪种买法：只按「Apple」类别和基础倍数算，选上面一种看得更准。', '沒分是哪種購買方式：只依「Apple」類別和基本倍數計算，選上面一種看得更準。') },
      { key: 'store', label: L('Apple Store', 'Apple Store 门店', 'Apple Store 門市'), cat: 'apple', catSure: false, aliases: ['Apple Store', '苹果店', '蘋果店'],
        paths: [{ cat: 'electronics', products: ['usbank-cash-plus'], basis: 'named', src: [CASHPLUS] }],
        note: L('Compared under Apple; the category posted is up to the issuer.', '按「Apple」类别和别的卡比，入账类别以发卡行为准。', '依「Apple」類別和別的卡比較，入帳類別以發卡機構為準。') },
      { key: 'online', label: L('apple.com or app, paid online', 'apple.com、App 买产品', 'apple.com、App 買產品'), cat: 'apple', catSure: false, aliases: ['apple.com', '苹果官网', '蘋果官網'],
        paths: [...ONLINE_RETAIL_PATHS, { cat: 'electronics', products: [] }],
        note: L('Only products ordered and paid on apple.com or the Apple Store app; the category posted is up to what the issuer receives.',
          '只算 apple.com、Apple Store App 下单付款的产品，入账类别以发卡行收到的商户信息为准。', '只算 apple.com、Apple Store App 下單付款的產品，入帳類別以發卡機構收到的商戶資訊為準。') },
      { key: 'music', label: L('Apple Music', 'Apple Music', 'Apple Music'), cat: 'apple', catSure: false, aliases: ['Apple Music'],
        paths: [{ cat: 'streaming', products: ['usbank-cash-plus'], basis: 'named', src: [CASHPLUS] }],
        note: L('Apple Music only; the category posted is up to the issuer.', '只算 Apple Music，入账类别以发卡行为准。', '只算 Apple Music，入帳類別以發卡機構為準。') },
      { key: 'services', label: L('App Store, iCloud, other services', 'App Store、iCloud 等服务', 'App Store、iCloud 等服務'), cat: 'apple', catSure: false, aliases: ['App Store', 'iCloud', 'iTunes'],
        note: L("App Store, iCloud, games and other digital content aren't treated as streaming or online shopping.", 'App Store、iCloud、游戏和别的数字内容不当成流媒体、网购。', 'App Store、iCloud、遊戲和其他數位內容不當成串流影音、網購。') },
      { key: 'reseller', label: L('Apple products from another store', '在别的商家买 Apple 产品', '在其他商家買 Apple 產品'), none: true,
        note: L("Buying Apple products from another retailer is not a purchase from Apple: it follows that retailer's category. Search that store, or pick its category below.",
          '在别的商家买 Apple 的产品，不算直接向 Apple 买：按那家商家的类别算。搜那家商家，或者在下面选它的类别。',
          '在其他商家買 Apple 的產品，不算直接向 Apple 購買：依那家商家的類別計算。搜尋那家商家，或在下面選它的類別。') },
    ],
    rules: [],
    ownCats: ['apple'],
    pending: [
      { on: 'accept', text: L("apple.com lists Amex, Discover, Mastercard, UnionPay and Visa. Store/app and Apple Account card-network lists remain unconfirmed; Apple Pay does not change the network.", "apple.com 列出 Amex、Discover、Mastercard、银联和 Visa；门店、App 与 Apple Account 的受理卡组织清单仍待确认；Apple Pay 不改变卡组织。", "apple.com 列出 Amex、Discover、Mastercard、銀聯與 Visa；門市、App 與 Apple Account 的受理卡組織清單仍待確認；Apple Pay 不改變卡組織。") },
      { on: 'channel:store', text: L('Cash+ names Apple Store as an electronics store; the store category for other issuers remains unconfirmed.',
        'Cash+ 点名 Apple Store 为电子产品店；其他发卡行的门店分类仍待确认。',
        'Cash+ 點名 Apple Store 為 3C 賣場；其他發卡機構的門市分類仍待確認。') },
      { on: 'channel:music', text: L('Apart from Cash+ (which lists Apple Music under TV, internet & streaming), whether other issuers count Apple Music as streaming is not confirmed.',
        '除了 Cash+（把 Apple Music 列在电视、网络和流媒体），别的发卡行算不算流媒体没确认。', '除了 Cash+（把 Apple Music 列在電視、網路和串流影音），其他發卡機構算不算串流影音沒確認。') },
      { on: 'channel:online', text: L('Customized Cash and Blue Cash Everyday use their respective online-retail definitions, not a named apple.com confirmation; other issuers, including Cash+ electronics, remain unconfirmed. The Amex retail-definition page could not be read this run.',
        'Customized Cash、Blue Cash Everyday 按各自网购定义推导，未点名 apple.com；其他发卡行（包括 Cash+ 电子产品店）仍待确认。本轮未读到 Amex 零售类别页正文。',
        'Customized Cash、Blue Cash Everyday 依各自網購定義推導，未點名 apple.com；其他發卡機構（包括 Cash+ 3C 賣場）仍待確認。本輪未讀到 Amex 零售類別頁正文。') },
      { on: 'channel:services', text: L('The current Amex online-retail definition excludes services and streaming. Other issuer classifications for App Store, iCloud and digital services remain unconfirmed.',
        'Amex 现行网上零售定义排除服务及流媒体；App Store、iCloud 等服务在其他发卡行的分类仍待确认。',
        'Amex 現行網路零售定義排除服務及串流影音；App Store、iCloud 等服務在其他發卡機構的分類仍待確認。') },
    ],
    sources: ['https://www.apple.com/shop/help/payments', 'https://support.apple.com/en-us/111741', 'https://support.apple.com/en-us/120400', 'https://learn.applecard.apple/3-percent-at-apple', CASHPLUS, BOA_CATS, BCE_AGREEMENT, AMEX_RETAIL], seen: '2026-12-20',
  },
  {
    key: 'home-depot', name: 'The Home Depot', region: 'US',
    aliases: ['Home Depot', 'The Home Depot', 'homedepot.com', '家得宝', '家得寶'],
    channels: [
      { key: 'store', label: L('U.S. store (incl. order online, pay in store)', '美国门店（含网上订、店里付）', '美國門市（含網路訂購、店內付款）'), cat: 'homeImprovement', catSure: false,
        paths: [{ cat: 'homeImprovement', products: ['boa-customized-cash'], basis: 'named', src: [BOA_CATS] }],
        note: L("Compared as home improvement; the category posted is the merchant code the issuer receives. Paying in store (Apple Pay included) isn't online shopping, and buying appliances doesn't make it an electronics store.",
          '按「家装建材」和别的卡比，入账类别以发卡行为准；店里付款（用 Apple Pay 也一样）不算网购，买电器也不算电子产品店。',
          '依「居家修繕」和別的卡比較，入帳類別以發卡機構為準；店內付款（用 Apple Pay 也一樣）不算網購，買家電也不算 3C 賣場。') },
      { key: 'online', label: L('homedepot.com or app, paid online', 'homedepot.com、App（在线付款）', 'homedepot.com、App（線上付款）'), cat: 'homeImprovement', catSure: false, accept: ['visa', 'mastercard', 'amex', 'discover'], aliases: ['homedepot.com'],
        paths: [{ cat: 'homeImprovement', products: ['boa-customized-cash'], basis: 'named', src: [BOA_CATS] }, ...ONLINE_RETAIL_PATHS],
        note: L('Compared as home improvement; where online shopping also applies, the higher one counts, not both. The category posted is up to what the issuer receives.',
          '按「家装建材」比；也算网购的取高的一条、不相加，入账类别以发卡行收到的商户信息为准。', '依「居家修繕」比較；也算網購的取高的一條、不相加，入帳類別以發卡機構收到的商戶資訊為準。') },
      { key: 'special', label: L('Rentals, installation, gift cards', '租赁、安装、礼品卡', '租賃、安裝、禮品卡'), none: true,
        note: L('Tool rentals, installation services and gift cards are special transactions, so ordinary purchase rewards are not compared here.',
          '工具租赁、安装服务、礼品卡是特殊交易：这里不按普通商品的奖励比较。', '工具租賃、安裝服務、禮品卡是特殊交易：這裡不依一般商品的回饋比較。') },
    ],
    rules: [],
    pending: [
      { on: 'accept', text: L('The website confirms Visa, Mastercard, American Express and Discover online. The in-store receipt guide explicitly discusses Apple Pay purchases; a complete store-network list and online wallet policy remain unconfirmed.',
        '官网确认网站收 Visa、Mastercard、American Express、Discover；门店收据指南明确提到 Apple Pay 消费。门店完整卡组织清单及网站钱包政策仍待确认。',
        '官網確認網站收 Visa、Mastercard、American Express、Discover；門市收據指南明確提到 Apple Pay 消費。門市完整卡組織清單及網站錢包政策仍待確認。') },
      { on: 'channel:store', text: L('Bank of America names The Home Depot under home improvement for Customized Cash; store classifications for other issuers remain unconfirmed.',
        'BoA 点名 The Home Depot 属于 Customized Cash 的家装和家居用品；其他发卡行的门店分类仍待确认。',
        'BoA 點名 The Home Depot 屬於 Customized Cash 的居家修繕與家具；其他發卡機構的門市分類仍待確認。') },
      { on: 'channel:online', text: L('Customized Cash and Blue Cash Everyday use their respective online-retail definitions for ordinary products paid online; other issuer classifications remain unconfirmed.',
        'Customized Cash、Blue Cash Everyday 按各自网购定义推导，仅限在线付款的普通商品；其他发卡行分类仍待确认。', 'Customized Cash、Blue Cash Everyday 依各自網購定義推導，僅限線上付款的一般商品；其他發卡機構分類仍待確認。') },
    ],
    sources: ['https://www.homedepot.com/c/receipt-lookup', 'https://www.homedepot.com/c/Paying_for_Your_Order', 'https://www.homedepot.com/c/Customer_Support_Answers', BOA_CATS, AMEX_RETAIL], seen: '2026-12-12',
  },
  {
    key: 'target', name: 'Target', region: 'US', aliases: ['Target', 'Target.com', '塔吉特'],
    channels: [
      { key: 'store', label: L('U.S. store (including pay in store)', '美国门店（含到店付款）', '美國門市（含到店付款）'), cat: 'other', accept: ['visa', 'mastercard', 'amex', 'discover'],
        note: L('Base rewards only; do not use grocery, department-store, furniture or electronics-store bonuses. Apple Pay is accepted.',
          '仅按基础奖励比较，不套用超市、百货、家具或电子产品店加成；门店支持 Apple Pay。',
          '僅依基本回饋比較，不套用超市、百貨、家具或 3C 賣場加碼；門市支援 Apple Pay。') },
      { key: 'online', label: L('Target.com or app, paid online', 'Target.com、App（在线付款）', 'Target.com、App（線上付款）'), cat: 'other', accept: ['visa', 'mastercard', 'amex', 'discover'], aliases: ['Target.com'],
        paths: ONLINE_RETAIL_PATHS,
        note: L('Ordinary goods sold by Target and paid online only, including online-paid pickup. Higher applicable rewards count once; online grocery bonuses do not apply. Apple Pay is accepted.',
          '只算 Target 自营普通商品、在线完成付款（含线上付款后自取）；适用奖励取高、不相加，不按在线超市加成。支持 Apple Pay。',
          '只算 Target 自營一般商品、線上完成付款（含線上付款後自取）；適用回饋取高、不相加，不依網路超市加碼。支援 Apple Pay。') },
      { key: 'special', label: L('Third parties, services, gift cards or installments', '第三方、服务、礼品卡或分期', '第三方、服務、禮品卡或分期'), none: true,
        note: L('Third-party sellers or checkout, services, gift cards and installment plans are not compared as ordinary Target purchases.',
          '第三方卖家或平台结账、服务、礼品卡和分期不按普通 Target 商品比较。',
          '第三方賣家或平台結帳、服務、禮品卡和分期不依一般 Target 商品比較。') },
    ],
    rules: [],
    pending: [
      { on: 'channel:store', text: L('Amex supermarket and Sapphire Preferred online-grocery terms exclude Target. Cash+ Program Rules explicitly award only 1% at Target; this rule takes precedence over the grocery sample listing. Other card-specific classifications remain unconfirmed.',
        'Amex 超市及 Sapphire Preferred 在线超市条款排除 Target。Cash+ 正式奖励规则明确 Target 仅得 1%，以此为准，不采用超市示例名单加成。其他具体卡的分类仍待确认。',
        'Amex 超市及 Sapphire Preferred 網路超市條款排除 Target。Cash+ 正式回饋規則明定 Target 僅得 1%，依此為準，不採用超市範例名單加碼。其他個別卡片分類仍待確認。') },
      { on: 'channel:online', text: L('Customized Cash and Blue Cash Everyday are derived from their own online-retail definitions, not a named Target confirmation. Other issuer online categories remain unconfirmed.',
        'Customized Cash、Blue Cash Everyday 是按各自网购定义推导，未点名确认 Target；其他发卡行的网购类别仍待确认。',
        'Customized Cash、Blue Cash Everyday 是依各自網購定義推導，未點名確認 Target；其他發卡機構的網購類別仍待確認。') },
    ],
    sources: [TARGET_PAY, CHASE_GROCERY, CASHPLUS, 'https://rewards.usbank.com/benefits/card/CashPlusBenefits/program-rules?cardType=V', BOA_CATS, AMEX_RETAIL], seen: '2026-12-11',
  },
  {
    key: 'michaels', name: 'Michaels', region: 'US', aliases: ['Michaels', 'Michaels.com', '麦克尔斯', '麥克爾斯', '迈克尔斯', '邁克爾斯'],
    channels: [
      { key: 'store', label: L('U.S. store', '美国门店', '美國門市'), none: true,
        note: L('Store card-network acceptance is still unconfirmed, so store purchases are not compared yet.',
          '门店受理的卡组织仍待确认，暂不比较门店消费。', '門市受理的發卡組織仍待確認，暫不比較門市消費。') },
      { key: 'online', label: L('Michaels.com, paid online', 'Michaels.com（在线付款）', 'Michaels.com（線上付款）'), cat: 'other', accept: ['visa', 'mastercard', 'amex', 'discover'], aliases: ['Michaels.com'],
        paths: ONLINE_RETAIL_PATHS,
        note: L('Ordinary goods sold by Michaels and paid on its U.S. website only. No department-store, furniture or home-improvement bonus is assumed. Confirm Apple Pay at checkout before selecting it.',
          '只算 Michaels 美国官网自营普通商品、在线完成付款；不预设百货、家具或家装加成。选择 Apple Pay 前先在结账页确认可用。',
          '只算 Michaels 美國官網自營一般商品、線上完成付款；不預設百貨、家具或居家修繕加碼。選擇 Apple Pay 前先在結帳頁確認可用。') },
      { key: 'special', label: L('Marketplace, services, gift cards or installments', '第三方卖家、服务、礼品卡或分期', '第三方賣家、服務、禮品卡或分期'), none: true,
        note: L('MakerPlace or other third-party sellers, framing and classes, gift cards and installment plans are not compared as ordinary retail purchases.',
          'MakerPlace 等第三方卖家、装裱和课程、礼品卡及分期不按普通零售商品比较。',
          'MakerPlace 等第三方賣家、裱框和課程、禮品卡及分期不依一般零售商品比較。') },
    ],
    rules: [],
    pending: [
      { on: 'accept', text: L('The public U.S. checkout card-entry text lists Visa, Mastercard, American Express and Discover. Store acceptance and ordinary-card Apple Pay support are still unconfirmed; the Affirm wallet instructions do not establish either.',
        '美国站公开结账页的填卡说明列 Visa、Mastercard、American Express、Discover；门店受理和普通卡的 Apple Pay 支持仍待确认，不能用 Affirm 钱包说明代替。',
        '美國站公開結帳頁的填卡說明列 Visa、Mastercard、American Express、Discover；門市受理和一般卡片的 Apple Pay 支援仍待確認，不能以 Affirm 錢包說明代替。') },
      { on: 'channel:store', text: L('Issuer classifications for U.S. Michaels stores remain unconfirmed; the goods sold do not establish a merchant category.',
        'Michaels 美国门店在各发卡行的分类仍待确认，不能按所卖商品推断商户类别。',
        'Michaels 美國門市在各發卡機構的分類仍待確認，不能依販售商品推斷商戶類別。') },
      { on: 'channel:online', text: L('Customized Cash and Blue Cash Everyday use their own online-retail definitions. Other issuer classifications remain unconfirmed; Instacart delivery does not establish the billing merchant or a grocery category.',
        'Customized Cash、Blue Cash Everyday 按各自网购定义推导；其他发卡行分类仍待确认。Instacart 配送不能证明收款商家或超市类别。',
        'Customized Cash、Blue Cash Everyday 依各自網購定義推導；其他發卡機構分類仍待確認。Instacart 配送不能證明收款商家或超市類別。') },
    ],
    sources: [MICHAELS_CHECKOUT, MICHAELS_TERMS, 'https://www.michaels.com/affirm', BOA_CATS, AMEX_RETAIL], seen: '2026-12-11',
  },
]);
