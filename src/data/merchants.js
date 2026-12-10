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
//   sources 这一家的规则、受理方式的出处；seen 哪天查阅的
// 资格、付款方式不知道的不当成满足：页面问一句（只在会影响结果时问）。商店卡（资料库的 store）只在它自己那一家出现。
import { L } from './l.js';

/** @typedef {import('./l.js').Text} Text */
/**
 * @typedef {{ key: string, label: Text, cat?: string, catSure?: boolean, accept?: readonly ('visa' | 'mastercard' | 'amex' | 'discover')[], none?: boolean, note?: Text }} MerchantChannel
 * @typedef {{ product: string, channels: readonly string[], rate: number, need?: { prime?: boolean }, from?: string, until?: string,
 *   key?: string, limit?: import('./catalog.js').EarnLimit, cap?: Text, note?: Text, src?: readonly string[] }} MerchantRule
 * @typedef {{ key: string, name: string, aliases: readonly string[], region: string, channels: readonly MerchantChannel[], rules: readonly MerchantRule[],
 *   note?: Text, sources: readonly string[], seen: string }} Merchant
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
        note: L("Compared with other cards as a grocery store: that is usual, but the category posted is the merchant code the issuer receives (Amex's grocery category page could not be opened this time).",
          '和别的卡按「超市」类别比：通常是这样算的，但实际入账的类别以发卡行收到的商户类别为准（这次没打开 Amex 的超市类别页）。',
          '和別的卡依「超市」類別比較：通常是這樣算的，但實際入帳的類別以發卡機構收到的商戶類別為準（這次沒打開 Amex 的超市類別頁）。') },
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
    sources: [PRIME_VISA, 'https://www.americanexpress.com/us/rewards-info/retail.htm'], seen: '2026-12-10',
  },
  {
    key: 'costco', name: 'Costco', region: 'US',
    aliases: ['Costco', 'Costco Wholesale', 'Costco.com', 'Costco gas', '好市多', '开市客', '開市客', '好事多', '好市多加油'],
    channels: [
      { key: 'warehouse', label: L('U.S. warehouse', '美国门店', '美國賣場'), cat: 'costco', catSure: false, accept: ['visa'],
        note: L("Other cards are compared under their warehouse-club rates; the category posted is the merchant code the issuer receives.", '别的卡按「会员店」的倍数比；实际入账的类别以发卡行收到的商户类别为准。', '別的卡依「會員店」的倍數比較；實際入帳的類別以發卡機構收到的商戶類別為準。') },
      { key: 'online', label: L('Costco.com', 'Costco.com 网站', 'Costco.com 網站'), cat: 'costco', catSure: false, accept: ['visa', 'mastercard'],
        note: L('How other issuers code Costco.com purchases (warehouse club or online shopping) is not confirmed; it follows the merchant code the issuer receives.', '别的发卡行把 Costco.com 算成会员店还是网购没确认，以发卡行收到的商户类别为准。', '其他發卡機構把 Costco.com 算成會員店還是網購沒確認，以發卡機構收到的商戶類別為準。') },
      { key: 'gas', label: L('Costco gas station', 'Costco 加油站', 'Costco 加油站'), cat: 'costcoGas', catSure: false, accept: ['visa'] },
    ],
    rules: [],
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
        note: L('Apple Store, apple.com, the App Store and Apple services. Other cards are compared under their base rate; buying on apple.com may count as online shopping with some issuers.',
          'Apple Store、apple.com、App Store、Apple 的服务。别的卡按基础倍数比；在 apple.com 网上买，有的发卡行可能算网购，以发卡行认定为准。',
          'Apple Store、apple.com、App Store、Apple 的服務。別的卡依基本倍數比較；在 apple.com 網路購買，有的發卡機構可能算網購，以發卡機構認定為準。') },
      { key: 'reseller', label: L('Apple products from another store', '在别的商家买 Apple 产品', '在其他商家買 Apple 產品'), none: true,
        note: L("Buying Apple products from another retailer is not a purchase from Apple: it follows that retailer's category. Search that store, or pick its category below.",
          '在别的商家买 Apple 的产品，不算直接向 Apple 买：按那家商家的类别算。搜那家商家，或者在下面选它的类别。',
          '在其他商家買 Apple 的產品，不算直接向 Apple 購買：依那家商家的類別計算。搜尋那家商家，或在下面選它的類別。') },
    ],
    rules: [],
    sources: ['https://support.apple.com/en-us/120400', 'https://learn.applecard.apple/3-percent-at-apple'], seen: '2026-12-10',
  },
]);
