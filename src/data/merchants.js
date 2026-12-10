// @ts-check
// 「用哪张卡」能直接查的商家（第一批：Whole Foods、美国 Costco、Apple）。只写官方正文确认过的（docs/research/merchant-product-evidence-2026-12-10.md），
// 没确认的照实标出来（catSure: false、note 写清楚），不为了搜得全编数据。key 固定（地址 ?m= 和上次查的记着它），不改不删。
// 每家：
//   name 官方名字（专有名词，不翻译）；aliases 搜索认的叫法（英文、中文简繁都写；大小写、全角半角、空格不管）；region 只适用于哪个国家 / 地区
//   channels 几种买法（门店、网站、加油站、别的商家……），每种：
//     cat 按哪个通用类别和别的卡比（CATEGORIES 的键）；catSure false = 只是建议（实际入账的类别以发卡行收到的商户类别为准），页面说一句；
//     accept 只收这几种卡组织的信用卡（不写 = 不限制）：先看刷不刷得了，再算奖励；Apple Pay 不改变底层的卡组织；
//     none: true = 这种买法这里不比较（第三方平台下单、在别的商家买 Apple 的产品），note 说为什么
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
 * @typedef {{ key: string, label: Text, cat?: string, catSure?: boolean, accept?: readonly ('visa' | 'mastercard' | 'amex' | 'discover')[], none?: boolean, note?: Text }} MerchantChannel
 * @typedef {{ product: string, channels: readonly string[], rate: number, need?: { prime?: boolean }, from?: string, until?: string,
 *   key?: string, limit?: import('./catalog.js').EarnLimit, cap?: Text, note?: Text, src?: readonly string[] }} MerchantRule
 * @typedef {{ key: string, name: string, aliases: readonly string[], region: string, channels: readonly MerchantChannel[], rules: readonly MerchantRule[],
 *   ownCats?: readonly string[], pending?: readonly { on: string, text: Text }[], note?: Text, sources: readonly string[], seen: string }} Merchant
 */

const PRIME_VISA = 'https://creditcards.chase.com/cash-back-credit-cards/amazon-prime-rewards';
const COSTCO_PAY = 'https://customerservice.costco.com/app/answers/answer_view/a_id/719/~/what-payment-methods-are-accepted-at-costco%3F';

/** @type {readonly Merchant[]} */
export const MERCHANTS = Object.freeze([
  {
    key: 'whole-foods', name: 'Whole Foods Market', region: 'US',
    aliases: ['Whole Foods', 'Whole Foods Market', 'WFM', 'Wholefoods', '全食', '全食超市', '全食市场', '全食市場'],
    channels: [
      { key: 'store', label: L('U.S. store', '美国门店', '美國門市'), cat: 'groceries', catSure: false,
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
      { on: 'channel:store', text: L("Amex's grocery category page could not be opened, so whether every issuer codes Whole Foods as a grocery store has not been read in full.",
        'Amex 的超市类别页没打开：Whole Foods 在各家发卡行是不是都算超市，还没读到正文。', 'Amex 的超市類別頁沒打開：Whole Foods 在各家發卡機構是不是都算超市，還沒讀到正文。') },
    ],
    sources: [PRIME_VISA, 'https://www.americanexpress.com/us/rewards-info/retail.htm'], seen: '2026-12-10',
  },
  {
    key: 'costco', name: 'Costco', region: 'US',
    aliases: ['Costco', 'Costco Wholesale', 'Costco.com', 'Costco gas', '好市多', '开市客', '開市客', '好事多', '好市多加油'],
    channels: [
      { key: 'warehouse', label: L('U.S. warehouse', '美国门店', '美國賣場'), cat: 'costco', catSure: false, accept: ['visa'],
        note: L("Other cards are compared under their warehouse-club rates; the category posted is the merchant code the issuer receives.", '别的卡按「会员店」的倍数比；实际入账的类别以发卡行收到的商户类别为准。', '別的卡依「會員店」的倍數比較；實際入帳的類別以發卡機構收到的商戶類別為準。') },
      { key: 'online', label: L('Costco.com', 'Costco.com 网站', 'Costco.com 網站'), cat: 'costco', catSure: false, accept: ['visa', 'mastercard'],
        note: L("Compared under Costco. Other cards' online-shopping rates aren't included, and whether Costco.com counts as a warehouse club or online shopping follows the merchant code the issuer receives, so this ranking may be incomplete.",
          '按「Costco」类别和别的卡比：别的卡的网购奖励没算进来，Costco.com 算会员店还是网购以发卡行收到的商户类别为准，排名不完整。',
          '依「Costco」類別和別的卡比較：別的卡的網購回饋沒算進來，Costco.com 算會員店還是網購以發卡機構收到的商戶類別為準，排名不完整。') },
      { key: 'gas', label: L('Costco gas station', 'Costco 加油站', 'Costco 加油站'), cat: 'costcoGas', catSure: false, accept: ['visa'] },
    ],
    rules: [],
    ownCats: ['costco', 'costcoGas'],
    pending: [
      { on: 'channel:online', text: L('How other issuers code Costco.com purchases (warehouse club or online shopping) is not confirmed, so online-shopping rates are not compared yet.',
        '别的发卡行把 Costco.com 算成会员店还是网购没确认，网购类别的奖励还没纳入比较。', '其他發卡機構把 Costco.com 算成會員店還是網購沒確認，網購類別的回饋還沒納入比較。') },
    ],
    note: L('U.S. Costco only, credit cards only: warehouses and gas stations take Visa; Costco.com takes Visa and Mastercard. Debit cards and other payment methods are not covered, and other countries differ.',
      '只适用于美国 Costco、只看信用卡：门店、加油站收 Visa；Costco.com 收 Visa 和 Mastercard。借记卡和别的付款方式不在这里，别的国家另算。',
      '只適用於美國 Costco、只看信用卡：賣場、加油站收 Visa；Costco.com 收 Visa 和 Mastercard。簽帳金融卡和其他付款方式不在這裡，其他國家另計。'),
    sources: [COSTCO_PAY, 'https://www.citi.com/credit-cards/costco-anywhere-visa-card'], seen: '2026-12-10',
  },
  {
    key: 'apple', name: 'Apple', region: 'US',
    aliases: ['Apple', 'Apple Store', 'apple.com', 'App Store', 'iTunes', 'iCloud', 'Apple Music', '苹果', '蘋果', '苹果店', '蘋果店', '苹果官网', '蘋果官網', '苹果商店'],
    channels: [
      { key: 'direct', label: L('Directly from Apple', '直接向 Apple 买', '直接向 Apple 購買'), cat: 'apple', catSure: false,
        note: L('Apple Store, apple.com, the App Store and Apple services are compared together, not separately. Other cards are compared at their base rate; their online-shopping or electronics rates may not be included, so this ranking may be incomplete.',
          'Apple Store、apple.com、App Store 和 Apple 的服务合在一起比，没有分开；别的卡按基础倍数比，它们在网购、电子产品类别的奖励可能没算进来，排名不完整。',
          'Apple Store、apple.com、App Store 和 Apple 的服務合在一起比較，沒有分開；別的卡依基本倍數比較，它們在網購、電子產品類別的回饋可能沒算進來，排名不完整。') },
      { key: 'reseller', label: L('Apple products from another store', '在别的商家买 Apple 产品', '在其他商家買 Apple 產品'), none: true,
        note: L("Buying Apple products from another retailer is not a purchase from Apple: it follows that retailer's category. Search that store, or pick its category below.",
          '在别的商家买 Apple 的产品，不算直接向 Apple 买：按那家商家的类别算。搜那家商家，或者在下面选它的类别。',
          '在其他商家買 Apple 的產品，不算直接向 Apple 購買：依那家商家的類別計算。搜尋那家商家，或在下面選它的類別。') },
    ],
    rules: [],
    ownCats: ['apple'],
    pending: [
      { on: 'channel:direct', text: L('Which category each issuer gives Apple Store, apple.com, App Store and Apple services purchases (online shopping, electronics…) is not confirmed, so they are not compared separately.',
        '各家发卡行把 Apple Store、apple.com、App Store 和 Apple 的服务算成哪一类（网购、电子产品……）没确认，没有分开比较。',
        '各家發卡機構把 Apple Store、apple.com、App Store 和 Apple 的服務算成哪一類（網購、電子產品……）沒確認，沒有分開比較。') },
    ],
    sources: ['https://support.apple.com/en-us/120400', 'https://learn.applecard.apple/3-percent-at-apple'], seen: '2026-12-10',
  },
]);
