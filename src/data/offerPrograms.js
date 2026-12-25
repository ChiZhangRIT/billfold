// @ts-check
// 银行优惠计划的公开查看入口，不是任何账户已领取的优惠，也不保证每张卡当前有活动。
import { L } from './l.js';

/** @typedef {{ name: string, url: string, note: import('./l.js').Text, auNote?: import('./l.js').Text, sources: readonly string[] }} OfferProgram */
/** @type {Readonly<Record<string, OfferProgram>>} */
export const MERCHANT_OFFER_PROGRAMS = Object.freeze({
  amex: Object.freeze({ name: 'Amex Offers', url: 'https://www.americanexpress.com/en-us/benefits/offers/',
    note: L('Amex Offers vary by card and account. Add each offer to the eligible card before purchasing and follow its terms.', 'Amex Offers 依卡和账户而异。消费前将具体优惠加入合格卡，按该项条款使用。', 'Amex Offers 依卡片和帳戶而異。消費前將個別優惠加入合格卡片，依該項條款使用。'),
    sources: ['https://www.americanexpress.com/us/customer-service/faq.find-add-amex-offers.html', 'https://www.americanexpress.com/en-us/benefits/offers/'],
  }),
  chase: Object.freeze({ name: 'Chase Offers', url: 'https://www.chase.com/personal/merchant-offers',
    note: L('View Chase Offers for this account, add an available offer, and use the same card for qualifying purchases. Offers vary by account.', '在 Chase 账户查看这张卡的 Chase Offers，加入具体优惠后，用同一张卡完成合格消费；活动依账户而异。', '在 Chase 帳戶查看這張卡的 Chase Offers，加入個別優惠後，以同一張卡完成合格消費；活動依帳戶而異。'),
    auNote: L('The primary cardmember or authorizing officer adds offers. Authorized users and employees may redeem offers already added to the account; they cannot add offers independently.', '优惠由主卡人或获授权负责人加入；附卡人和员工可使用账户已加入的优惠，不能独立加入。', '優惠由正卡持卡人或獲授權負責人加入；附卡持卡人和員工可使用帳戶已加入的優惠，不能獨立加入。'),
    sources: ['https://www.chase.com/personal/merchant-offers/faqs'],
  }),
  wf: Object.freeze({ name: 'My Wells Fargo Deals', url: 'https://www.wellsfargo.com/help/checking-savings/debit-card-faqs/',
    note: L('Find My Wells Fargo Deals in your account summary or details. Activate an available deal and meet its terms with an eligible card.', '在账户概览或详情查看 My Wells Fargo Deals，激活具体优惠，并用合格卡按该项条款消费。', '在帳戶總覽或詳情查看 My Wells Fargo Deals，啟用個別優惠，並以合格卡片依該項條款消費。'),
    auNote: L('An eligible card attached to the shared account may redeem an activated deal. The reward is credited to the shared account.', '共享账户下的合格卡可使用已激活的优惠，返还记入共享账户。', '共用帳戶下的合格卡片可使用已啟用的優惠，回饋記入共用帳戶。'),
    sources: ['https://www.wellsfargo.com/assets/pdf/personal/my-wells-fargo-deals/terms-and-conditions-english.pdf'],
  }),
  boa: Object.freeze({ name: 'Bank of America cash back deals', url: 'https://promotions.bankofamerica.com/en/deals',
    note: L('View cash back deals in Bank of America Online or Mobile Banking. Follow each deal’s activation or shopping-link requirements and eligible payment terms.', '在 Bank of America 网银或 App 查看现金返还优惠（BankAmeriDeals），按每项要求激活或经指定链接购物，并使用合格付款方式。', '在 Bank of America 網路銀行或 App 查看現金回饋優惠（BankAmeriDeals），依每項要求啟用或經指定連結購物，並使用合格付款方式。'),
    auNote: L('Authorized users who are not joint account owners cannot view deals with their own Online Banking ID. Confirm the account’s offers with the account owner.', '不是联名账户持有人的附卡人，不能用自己的网银 ID 查看优惠；请与账户持有人确认具体活动。', '不是聯名帳戶持有人的附卡持卡人，不能以自己的網路銀行 ID 查看優惠；請與帳戶持有人確認個別活動。'),
    sources: ['https://promotions.bankofamerica.com/en/deals'],
  }),
  usbank: Object.freeze({ name: 'U.S. Bank cash-back deals', url: 'https://www.usbank.com/online-mobile-banking/activate-your-cash-back-deals.html',
    note: L('View cash-back deals in U.S. Bank Online Banking or the app. Activate an available deal before a qualifying purchase; eligibility and terms vary.', '在 U.S. Bank 网银或 App 查看 cash-back deals，合格消费前激活具体活动；资格和条件以账户显示为准。', '在 U.S. Bank 網路銀行或 App 查看 cash-back deals，合格消費前啟用個別活動；資格和條件依帳戶顯示為準。'),
    sources: ['https://www.usbank.com/online-mobile-banking/activate-your-cash-back-deals.html'],
  }),
  capone: Object.freeze({ name: 'Capital One Offers', url: 'https://www.capitalone.com/learn-grow/money-management/capital-one-offers/',
    note: L('Check Capital One Offers in your account. Online offers may require shopping through the offer link in the same browser session within 24 hours; in-store offers require activation and the specified card. This is separate from Capital One Shopping.', '在账户查看 Capital One Offers。网上活动可能要求经活动链接、在同一浏览器会话内于 24 小时内购物；门店活动须先激活并用指定卡。此计划与 Capital One Shopping 分开。', '在帳戶查看 Capital One Offers。網路活動可能要求經活動連結、在同一瀏覽器工作階段內於 24 小時內購物；門市活動須先啟用並用指定卡。此計畫與 Capital One Shopping 分開。'),
    sources: ['https://www.capitalone.com/learn-grow/money-management/capital-one-offers/'],
  }),
  citi: Object.freeze({ name: 'Citi Merchant Offers', url: 'https://online.citi.com/US/ag/products-offers/merchantoffers',
    note: L('Sign in to check whether Citi Merchant Offers is available for this card. Record only offers actually shown for the selected account and follow their terms.', '登录后查看这张卡是否提供 Citi Merchant Offers，只记录所选账户实际显示的活动，并按该项条款使用。', '登入後查看這張卡是否提供 Citi Merchant Offers，只記錄所選帳戶實際顯示的活動，並依該項條款使用。'),
    sources: ['https://online.citi.com/US/ag/products-offers/merchantoffers', 'https://www.citigroup.com/rcs/citigpa/storage/public/investor-day/citi-ID26-us-consumer-cards-presentation.pdf'],
  }),
  macysAmex: Object.freeze({ name: 'Macy’s Amex Offers', url: 'https://www.macys.com/p/credit-service/benefits/',
    note: L('Macy’s lists Amex Offers for its American Express card. Use the Macy’s official benefits entry and check each offer’s eligibility; this is a Citi-issued card, not an American Express-issued account.', 'Macy’s 为其 Amex 卡列有 Amex Offers。请从 Macy’s 官方权益入口查看每项资格；这张卡由 Citi 发行，不使用 Amex 自营卡账户入口。', 'Macy’s 為其 Amex 卡列有 Amex Offers。請從 Macy’s 官方權益入口查看每項資格；這張卡由 Citi 發行，不使用 Amex 自營卡帳戶入口。'),
    sources: ['https://www.macys.com/p/credit-service/benefits/'],
  }),
});

// 只匹配已核对过的计划范围，不凭卡组织或 bank 字样推断。未知发卡行不自动添加。
export const ISSUER_OFFER_PROGRAMS = Object.freeze({ amex: 'amex', chase: 'chase', boa: 'boa', usbank: 'usbank', capone: 'capone', citi: 'citi' });
// Wells Fargo 条款排除联名卡和商业卡；店卡不能因同由 Wells Fargo 发行就套用。
export const WF_DEALS_PRODUCTS = Object.freeze(['wf-active-cash', 'wf-autograph', 'wf-autograph-journey']);
