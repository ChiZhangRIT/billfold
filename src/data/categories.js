// @ts-check
// 「用哪张卡」的消费类别，也是页面上的顺序。parent：上级类别——一张卡没有专门给这个类别的倍数时，看它的上级
// （刷希尔顿：先看 hilton，再看 hotels、travel，最后是每张卡的 other）。显示的字在 src/strings/earn.js 的 cat.<key>。
// 键只能加，不能改名、不能删（资料库的攒点规则、用户上次看的类别 earnCat 都记着它）。

/** @typedef {{ key: string, parent: string | null }} Category */

/** @type {readonly Category[]} */
export const CATEGORIES = Object.freeze([
  { key: 'dining', parent: null },
  { key: 'fastFood', parent: 'dining' },             // 快餐（Cash+ 能选；别的卡的餐饮倍数照样算到这里）
  { key: 'groceries', parent: null },
  { key: 'onlineGrocery', parent: 'groceries' },      // 网上买菜（Instacart 这类；CSP 的 3x 不含 Walmart、Target、会员店）
  { key: 'wholesale', parent: null },                 // 会员店：Costco、Sam's Club、BJ's
  { key: 'costco', parent: 'wholesale' },
  { key: 'gas', parent: null },
  { key: 'costcoGas', parent: 'gas' },
  { key: 'ev', parent: null },                        // 电动车充电（有的卡和加油算在一起，规则里两个都写）
  { key: 'travel', parent: null },
  { key: 'flights', parent: 'travel' },               // 直接向航空公司买的机票
  { key: 'delta', parent: 'flights' },                // 航空联名卡只在自己家买机票才有的倍数：放在各家航空下面，「机票」不会把它们排上来
  { key: 'united', parent: 'flights' },
  { key: 'southwest', parent: 'flights' },
  { key: 'aa', parent: 'flights' },
  { key: 'aircanada', parent: 'flights' },
  { key: 'hotels', parent: 'travel' },
  { key: 'hilton', parent: 'hotels' },
  { key: 'marriott', parent: 'hotels' },
  { key: 'ihg', parent: 'hotels' },
  { key: 'hyatt', parent: 'hotels' },
  { key: 'carRental', parent: 'travel' },
  { key: 'cruises', parent: 'travel' },
  { key: 'transit', parent: null },                   // 打车、地铁、火车、停车、过路费：有的卡算旅行，有的单独算，规则里写明
  { key: 'portal', parent: null },                    // 通过这张卡发卡行自己的旅行网站订（Chase Travel、Amex Travel……）
  { key: 'streaming', parent: null },
  { key: 'entertainment', parent: null },
  { key: 'movies', parent: 'entertainment' },         // 电影院（Cash+ 能选的是电影院，不是所有娱乐）
  { key: 'liveEntertainment', parent: 'entertainment' }, // 现场娱乐：演出、球赛、景点（Custom Cash 写的是这个，不是所有娱乐、也不含电影院）
  { key: 'drugstores', parent: null },
  { key: 'online', parent: null },                    // 网购（美国网上零售）
  { key: 'amazon', parent: 'online' },
  { key: 'apple', parent: null },
  { key: 'department', parent: null },                // 百货商店（Cash+ 能选）
  { key: 'electronics', parent: null },               // 电子产品店（Cash+ 能选）
  { key: 'clothing', parent: null },                  // 服装店（Cash+ 能选的是指定的几家）
  { key: 'sportingGoods', parent: null },             // 体育用品店（Cash+ 能选）
  { key: 'homeImprovement', parent: null },           // 家装建材（Customized Cash 的「家装和家居用品」）
  { key: 'furniture', parent: null },                 // 家具店（Cash+ 能选；Customized Cash 的「家装和家居用品」用 also 带上它：别的卡的家居建材倍数不算家具店）
  { key: 'gym', parent: null },                       // 健身房（Cash+ 能选）
  { key: 'phone', parent: null },                     // 手机话费、网费、有线电视
  { key: 'cellPhone', parent: 'phone' },              // 手机话费（Cash+ 分开的两类：手机话费、电视 / 网络 / 流媒体）
  { key: 'tvInternet', parent: 'phone' },             // 网费、有线电视
  { key: 'office', parent: null },                    // 办公用品店
  { key: 'computerServices', parent: null },          // 电脑服务（BoA 商业版 Customized Cash 能选）
  { key: 'consulting', parent: null },                // 商业咨询服务（同上）
  { key: 'utilities', parent: null },                 // 水电燃气
  { key: 'rent', parent: null },
  { key: 'other', parent: null },                     // 其他所有消费：每张卡的基础倍数
].map(c => Object.freeze(c)));

/** 概览上「用哪张卡」的八个常用类别 */
export const QUICK_CATS = Object.freeze(['dining', 'groceries', 'gas', 'travel', 'hotels', 'flights', 'online', 'other']);
