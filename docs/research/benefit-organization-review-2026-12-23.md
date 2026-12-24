# 2026-12-23：福利分类竞品研究与全卡整理审计

## 结论与范围

需要重新统一分类规则和展示入口，而非再给四个大分组各加几项。上轮“额度与优惠／消费达标／房券与其他券／其他权益”把权益性质、取得方式和记录方式混在同一层，仍会产生重复、错放和找不到的情况。

本文件记录改动前的研究与审计；实施与验证见 [重整记录](benefit-organization-applied-2026-12-23.md)。

这次逐卡检查的是 `f23d182` 中**公开资料库的全部 68 个信用卡产品**，不是任何人的持有清单。共 134 个稳定福利 key、146 条规则版本、26 条目标、321 条其他权益说明。多版本有合法的生效区间，不能当成重复资料删掉。研究阶段没有重新核实这 68 张卡的金融条款，也没有修改程序、金额、资格、历史日期或私人记录。

按本次设计审计的整理工作量，28 张优先拆分及关联，19 张主要归类与去重，21 张基本沿用现有内容、应用统一展示即可。这是设计工作量判断，不是“28 张金融资料错误”。逐卡表和机器可读记录见文末及 [审计清单](benefit-organization-audit-2026-12-23.json)。

## 同类 App 实际怎么组织

以下来自官方公开页面和截图，没有登录 App 或银行账户。它们是组织方式的参考，不是 Billfold 金融资料的证据。

| App | 可确认的组织方式 | 对 Billfold 的启发 |
| --- | --- | --- |
| CardPointers | Offers 统一列追踪项目；Standard／Personal 区分随卡权益和个人定向优惠。可按卡、用途、收藏、到期等筛选／排序，并按同类 offer 分组 | 统一入口和多维筛选；随卡／定向是来源维度，不能替代“现金／券／会籍”等性质分类 |
| MaxRewards | 当前官网移动端示意把 Offers、Benefits 分开；Benefits 显示周期与已用进度，有 Type／Cards／Usage 等筛选。官方帮助另有 Bonus／Retention Tracker | 持卡权益、商户定向优惠、达标进度各自有清晰含义，仍可在一张卡中汇总 |
| Travel Freely | 官网强调信用卡台账、开卡奖励截止、年费和申卡时机提醒 | 奖励截止和卡片管理是事件／任务；不必把它们与日常可用额度堆在一个类别里 |

原始来源：

- CardPointers：[Personal vs Standard Offers](https://help.cardpointers.com/article/69-what-are-personal-vs-standard-offers)、[Filtering and Sorting Offers](https://help.cardpointers.com/article/57-filtering-and-sorting-offers)。阅读了官方筛选界面截图：卡、类型、用途、排序是独立选项，Standard Offers 示例显示具体的已用／剩余。
- MaxRewards：[当前移动端页面与界面示意](https://maxrewards.com/mobile-apps)、[当前移动端更新记录](https://maxrewards.com/whats-new/mobile)、[Bonus or Retention Tracker](https://help.maxrewards.com/en/articles/7278518-how-to-add-a-bonus-or-retention-tracker)。2024 年帮助文章把 Benefits 放在 More，而当前官网底栏示意包含 Benefits；不把旧导航位置写成当前事实，参考其功能区分。
- Travel Freely：[官网功能介绍](https://travelfreely.com/)。只据此确认它强调台账和提醒，不推断它完全没有其他功能。

Billfold 可以继续手动记录，用同样的分类和筛选改善组织；这项设计不依赖接入交易或自动激活优惠。

## 目前的具体问题

1. **分类层级混用。** “房券”描述奖励是什么，“消费达标”描述如何获得，“其他权益”取决于是否实现了追踪。同一个免费房晚因来自周年、消费或开卡奖励而被拆到不同地方。
2. **服务是默认兜底。** `perkKind` 把未显式包成 status／protection 的说明全部归 service。321 条说明中 190 条因这个规则归服务，内含休息室、现金折扣、年度积分、生日优惠、转点规则等，并非都属于服务。
3. **相同性质处理不一致。** Boundless／Hyatt 的年度定级晚数存在到账目标；其他 Marriott 卡的年度晚数仍是会籍说明。Venture X 周年里程以 `count: 1`、`worth: 100` 的非券福利记录，而 Southwest 周年积分留在服务说明。它们都应先表达“奖励到账”，不能用现金额度或用掉一次的口径代替。
4. **一条文字包含多种权益。** Southwest Plus `perk:4` 同时写选座／登机待遇和折扣码；Delta Reserve 同时写休息室次数和消费解锁；IHG Premier 同时写 Gold 与年度定级晚数。各部分的条件、状态和动作不同，应拆开再关联。
5. **存在重复和跨模块错放。** Autograph `perk:0` 和 `perk:2` 重复描述手机保障；多张卡把兑换规则、Points Boost、限时攒点倍数继续放在其他权益。Boundless／Hyatt 的年度赠晚说明与目标也没有统一身份。
6. **“全部”不等于完整目录。** `goalRows` 会在用户未记过该目标时跳过 `deposit`，福利页的全部筛选之后才执行。用编造的 Boundless 卡验证：卡片页有 3 条目标，福利页只列其中 2 条。避免自动挂待办可以保留，但完整权益目录仍应列出该事实。
7. **取得奖励与使用奖励没有统一连接。** 达标后还要记实际收到，再记录使用或到期；目前进度、券台账、说明分别存在。Brilliant 选择奖励、Reserve 一次解锁多项、Citi 续卡后发折扣凭证尤其容易停在中间。

这批问题属于信息结构与记录口径审计。上列金额和名称仅用来定位现有目录项，不代表本轮确认它们仍适用于任何具体账户。

## 建议采用的统一分类

“福利”保留为总入口，取消“其他权益”这个兜底大类。每项先按性质分类，跟踪能力和证据状态另列。

| 权益性质 | 例子 | 合适的动作 |
| --- | --- | --- |
| 返还与优惠 | 月度返还、订阅返还、每次住宿优惠、交易折扣 | 记使用／查看使用条件；区分周期额度与按次待遇 |
| 房券、机票券与通行证 | 免费房券、同伴券、机票折扣凭证、休息室通行证 | 记收到、实际到期日、使用／预约状态 |
| 会员与出行待遇 | 酒店／租车会员、休息室会员、行李、优先登机、早餐／升级 | 登记／激活状态、查看资格；有次数上限才显示次数 |
| 积分与定级奖励 | 周年积分、Elite Night Credits、SQC、MQD、LP 加赠 | 记实际到账；消费条件可链接进度，不当作可用现金或房券 |
| 保险与购物保障 | 延误、租车、行李、手机、购物／退货保障、延保 | 查资格、保额、期限与理赔入口；保额不计入可用余额 |
| 服务与费用 | 礼宾、收费援助、附卡服务、海外手续费等 | 看说明与费用；不强做周期进度 |

普通攒点倍数、消费类别、转点比例和兑换方法仍在“攒点与用点”，权益处可提供相关入口，不再复制长段规则。限时加倍属于攒点活动，临近结束可进入提醒。

分类之外保留三个独立维度：

- **取得方式**：持卡自动获得、先登记、消费达标、周年、开卡奖励、个人定向、手动记录。一个消费门槛可以解锁多个权益，一个权益也可有多个来源。
- **当前状态**：待激活、资格待确认、未达标、已达标待发放、已收到可用、已用完、过期、不适用。状态随实际阶段显示，不要求所有类型拥有同一套状态。
- **规则与适用范围**：周期／按次、主卡／AU／账户共用、额度与单位、实际有效期、版本、官方来源与未确认事实。证据不足仍放在正确性质的类别里，显示限制；不因未知而塞回“其他”。

同一项权益只有一份定义与历史，列表、进度及台账引用它。**同一个“免费房晚”不会因为获得方式改变，就被当成三种不同的权益类型。** 主卡与 AU 的展示不等于各有一份账户额度。

## 两个页面怎么用

福利总页和单卡福利页采用同样口径：

- **可用**：实际符合资格、现在能用的额度、优惠及已收到的券；默认按到期／重置时间排。按次待遇写“每次预订”，不写虚构的年度剩额。
- **进度**：待登记／激活、消费或资格点数达标进度、待到账；新周期的资格按规则重新确认。只出现需要动作的内容。
- **全部权益**：包括会籍、保险、服务、待确认及尚未开始的项目；按上述性质分类。可以查到全部，并不意味着全部计入提醒或可用余额。

再用“卡片／用途／快到期／收藏”等筛选或分组取代无止境的纵向大区块。“全部权益”由完整目录生成，不能用“是否记过用量”决定能否被找到。卡片详情的账户资料、开卡奖励摘要、攒点用点和历史记录仍可保留；点击奖励或进度时进入对应的统一记录。

## 用已有例子检验规则

| 例子 | 性质归属 | 取得／记录过程 |
| --- | --- | --- |
| Boundless DoorDash 优惠 | 返还与优惠 | 先满足激活与资格条件，再显示对应月／季可用优惠；会员本身是关联的会员待遇 |
| 每 $5,000 加定级晚数 | 积分与定级奖励 | 消费累计是进度，实际发放是到账；不是免费房券，不编清零点 |
| 每年自动赠送 15 晚 | 积分与定级奖励 | 全部权益总能找到，是否加入到账提醒可选；不放在消费达标中要求刷卡 |
| 从开卡奖励获得的 Hilton 免费房券 | 房券、机票券与通行证 | 来源标开卡奖励；到账后按实物券的有效期提醒，奖励达标状态独立保存 |
| Brilliant 自选奖励 | 选择资格及具体选中的奖励 | 先达标、再选一项，选定后按实际类型管理，不能默认生成房券 |
| 收到 Citi 机票折扣凭证 | 房券、机票券与通行证 | 先满足消费与续卡条件，再按实际收到的凭证记录及提醒到期 |

## 整理顺序与保护要求

1. 先确定上述权益性质、状态与取得方式的独立关系，建立统一完整目录。旧 `benefits`／`goals`／`perks` 可先做兼容映射，**不因改 UI 就换稳定 key**。
2. 先打通代表性复杂场景：Boundless、Hilton、Hyatt、Venture X、Southwest、Citi AA。确认自动赠送、消费解锁、实际券和会籍都能表达，再套用全卡清单。
3. 按优先级处理剩余卡；只重排已证实内容。全文未取得的政策仍保留限制，分类整理不自动提升核对状态。
4. 去重时同步维护 coverage、pending 引用，保留旧用量、个人券、到账状态、历史版本及 AU 说明。估值、合格消费、保额、积分、券张数与实际节省分别处理。
5. 验收应包含：全部目录可发现；可用不含未确认资格；同一权益不重复计数；自动赠送不显示刷卡门槛；收到后能继续追踪使用；保险保额不加进余额；多版本不因合并而丢历史。

本轮产出是研究与全卡审计，**尚未应用这套新分类或修改金融资料**。先前代码已通过的测试证明既定行为实现一致，不代表原来的分类方案已经满足这次新的使用需求。

## 全部 68 张卡的审计表

P1：优先拆分及关联（28 张）；P2：归类、移位与去重（19 张）；P3：沿用主体内容并采用统一展示（21 张）。P3 仍需要统一入口和空状态，但不用重写已有权益。福利项数是稳定 key 数，规则版本数包含合法历史和资格版本。零条目不表示发卡机构没有任何权益。

| 序号 | 产品 | 福利项／规则版本 | 目标 | 其他权益 | 整理级别 | 逐卡发现与处理方向 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| 1 | Amex Gold (`amex-gold`) | 4／4 | 0 | 4 | P1 | perk:0 的按住宿待遇与月／半年返还分清；THC 不因是说明就归服务。 |
| 2 | Amex Green (`amex-green`) | 1／1 | 0 | 2 | P3 | 现有 CLEAR 返还与保险沿用；费用信息低优先级，保障按险种查看。 |
| 3 | Amex Platinum (`amex-platinum`) | 13／17 | 0 | 6 | P1 | 休息室次数、消费解锁、酒店／租车会员及 FHR 待遇需拆开；充值额、返还、预订优惠分清。 |
| 4 | Blue Business Plus (`amex-blue-business-plus`) | 0／0 | 0 | 3 | P2 | perk:0 混合年费与 MR 属性；回基本资料／攒点用点，Expanded Buying Power 归服务。 |
| 5 | Blue Cash Everyday (`amex-blue-cash-everyday`) | 2／2 | 0 | 3 | P2 | 两项月度返还结构可沿用；资格、订阅续费、付款条件用状态／条件表达，保障不混入额度。 |
| 6 | Blue Cash Preferred (`amex-blue-cash-preferred`) | 0／0 | 0 | 1 | P3 | 目录当前只列一条组合保障；轻量归组，不能据零额度断言没有其他福利。 |
| 7 | Business Gold (`amex-business-gold`) | 2／2 | 0 | 10 | P1 | Squarespace、ChatGPT 的年度返还仍在服务文字里；应按权益性质呈现，起日缺口保留；THC 按预订。 |
| 8 | Business Platinum (`amex-business-platinum`) | 6／6 | 0 | 6 | P1 | 休息室次数／消费解锁、会员、按住宿待遇、Pay with Points 返还混在 perks；需原子化并关联用点规则。 |
| 9 | Delta Gold (`amex-delta-gold`) | 2／2 | 1 | 5 | P2 | 行李、登机、机上折扣、积分订票折扣归出行／优惠；消费解锁 Flight Credit 连接收到后的实际凭证。 |
| 10 | Delta Platinum (`amex-delta-platinum`) | 5／5 | 0 | 6 | P1 | MQD 自动赠送与每 $20 累积混成一条；与可消费余额、实际同伴券分开，待遇拆项。 |
| 11 | Delta Reserve (`amex-delta-reserve`) | 5／5 | 0 | 7 | P1 | Sky Club 次数与 $75,000 解锁、MQD 自动赠送与消费累计均需拆项／关联；Centurion 是另一待遇。 |
| 12 | Hilton Aspire (`amex-hilton-aspire`) | 5／5 | 1 | 18 | P1 | 同一张卡同时有定期返还、按次酒店优惠、周年券、消费券、会籍及限时餐饮折扣；应统一对象后提供不同视图。 |
| 13 | Hilton Business (`amex-hilton-business`) | 1／1 | 1 | 5 | P1 | 旧消费房券和 Priority Pass 资格待确认，放对应类型并标状态；不要留在普通服务中或推断已取消。 |
| 14 | Hilton Honors (`amex-hilton-honors`) | 0／0 | 1 | 11 | P1 | 有额度上限及期限的 Venue 折扣放优惠；会员／保障／服务分别归类；个人奖励券沿用独立来源。 |
| 15 | Hilton Surpass (`amex-hilton-surpass`) | 1／1 | 2 | 4 | P1 | 消费房券连接券台账；待确认的旧休息室放出行待遇并保留限制，National 与 Gold 分开。 |
| 16 | Marriott Bevy (`amex-marriott-bevy`) | 0／0 | 1 | 4 | P1 | 15 个定级房晚与 $15,000 实际房券明确区别；每次入住加 1,000 点不再当通用服务。 |
| 17 | Marriott Brilliant (`amex-marriott-brilliant`) | 3／3 | 1 | 5 | P1 | 25 个定级房晚、会员、休息室、按住宿优惠、自选奖励分别呈现；选择结果不能默认房券。 |
| 18 | Marriott Business (`amex-marriott-business`) | 1／1 | 1 | 4 | P1 | 15 个定级房晚、消费额外房券、周年房券、住宿折扣、会籍分开；奖励来源不同不影响券的统一台账。 |
| 19 | Apple Card (`apple-card`) | 0／0 | 0 | 10 | P1 | ACMI 属支付方式；Daily Cash 与 3% 名单归攒点用点；Booking.com、Hertz、Uber One 分解成会员／优惠／资格条件。 |
| 20 | Business Customized Cash (`boa-business-customized-cash`) | 0／0 | 0 | 0 | P3 | 目录无 benefits／goals／perks；沿用攒点资料，福利空状态明确为未收录，不补造权益。 |
| 21 | Business Unlimited Cash (`boa-business-unlimited-cash`) | 0／0 | 0 | 8 | P2 | perk:0 兑换与到期规则移至用点；员工卡服务与保险分别显示。 |
| 22 | Customized Cash (`boa-customized-cash`) | 0／0 | 0 | 0 | P3 | 目录无已列的福利项目；纳入统一空状态和资料覆盖说明，不编造可追踪额度。 |
| 23 | Premium Rewards (`boa-premium-rewards`) | 2／2 | 0 | 2 | P3 | 现有两项返还与保障分类基本可用，套统一展示即可。 |
| 24 | Premium Rewards Elite (`boa-premium-rewards-elite`) | 3／3 | 0 | 4 | P2 | Priority Pass 归会员／出行；积分支付机票折扣归用点，和年度返还分开。 |
| 25 | Travel Rewards (`boa-travel-rewards`) | 0／0 | 0 | 3 | P2 | perk:1 的完整兑换与过期说明回用点；外汇费用回费用／基本资料；保障保留。 |
| 26 | Unlimited Cash (`boa-unlimited-cash`) | 0／0 | 0 | 0 | P3 | 目录无福利条目；沿用攒点，不把空目录显示成全卡没有权益。 |
| 27 | Quicksilver (`capone-quicksilver`) | 0／0 | 0 | 1 | P3 | 目前只有海外手续费说明；归费用，不需要创建福利进度。 |
| 28 | Savor (`capone-savor`) | 0／0 | 0 | 2 | P2 | Dining／Entertainment 作为活动与预订服务；和基本费用分清，无需虚构周期。 |
| 29 | Venture (`capone-venture`) | 1／1 | 0 | 3 | P2 | 有限次数休息室与租车会籍拆开；次数和当前资格没有完整证据时只给说明，不默认可用。 |
| 30 | Venture X (`capone-venture-x`) | 3／3 | 0 | 7 | P1 | 周年 10,000 里程目前按 count:1 使用次数记录，应按奖励到账管理；酒店按次优惠、休息室、会籍分清。 |
| 31 | Aeroplan (`chase-aeroplan`) | 4／4 | 3 | 4 | P1 | SQC 自动赠送不属于消费达标；旧月度加赠按状态保留；实际积分、SQC 和会籍不能互当余额。 |
| 32 | Freedom Flex (`chase-freedom-flex`) | 0／0 | 0 | 3 | P3 | 现有项目均为保障；统一险种入口即可，不必强做可用额度。 |
| 33 | Freedom Unlimited (`chase-freedom-unlimited`) | 1／1 | 0 | 8 | P2 | Chase Offers 是定向优惠说明；UR 兑换回用点；DashPass、返还和保障各归其类。 |
| 34 | IHG Premier (`chase-ihg-premier`) | 7／7 | 2 | 3 | P1 | 自动 Gold 与年度 15 ENC 复合说明要拆；消费升级、餐饮券、周年房券和合作优惠关联资格。 |
| 35 | IHG Traveler (`chase-ihg-traveler`) | 3／3 | 2 | 11 | P1 | 第四晚免费资格与具体预订待遇关联，不重复成两份；旧积分过渡、自动 5 ENC 与消费金卡分清。 |
| 36 | Ink Cash (`chase-ink-cash`) | 1／1 | 0 | 11 | P2 | 兑换规则回用点；Instacart+ 会员与额度关联；员工卡、收费援助与保险拆分。 |
| 37 | Ink Preferred (`chase-ink-preferred`) | 0／0 | 0 | 5 | P3 | 现有以保险为主；沿用保障分组、付款前提及海外费用说明。 |
| 38 | Ink Unlimited (`chase-ink-unlimited`) | 1／1 | 0 | 6 | P2 | Lyft 5% 属限时攒点；perk:5 混合保险与收费援助，应拆开，Instacart 会员与额度关联。 |
| 39 | Marriott Bold (`chase-marriott-bold`) | 3／3 | 0 | 2 | P2 | 现有伙伴额度与 Silver 可沿用；用相同入口呈现资格与会员，套用统一分类。 |
| 40 | Marriott Boundless (`chase-marriott-boundless`) | 6／7 | 3 | 13 | P1 | 15 ENC 同时在 goals 与 perks；建立一个权益对象的到账／说明视图；DashPass 会员与月季优惠关联但不合并额度。 |
| 41 | Prime Visa (`chase-amazon-prime`) | 0／0 | 0 | 3 | P3 | 无年费及 Prime 前提放基础资料／资格；购物保障按现有信息归组。 |
| 42 | Ritz-Carlton (`chase-ritz-carlton`) | 5／5 | 0 | 5 | P1 | Gold 与 15 ENC 拆开；主卡与 AU 的 PP 资格是持有人维度；$100 住宿优惠按预订归类。 |
| 43 | Sapphire Preferred (`chase-sapphire-preferred`) | 3／4 | 0 | 12 | P1 | Points Boost、周年加赠历史及 Lyft／Peloton 倍数回用点／攒点活动；Apple TV 与 DashPass 归会员。 |
| 44 | Sapphire Reserve (`chase-sapphire-reserve`) | 10／16 | 1 | 7 | P1 | $75,000 一次解锁多种奖励，需关联具体权益；会员、按期返还与用点估值分开。 |
| 45 | Southwest Plus (`chase-southwest-plus`) | 3／3 | 0 | 6 | P1 | 周年积分与年度资格点数按到账管理；perk:4 混合选座待遇与一张折扣码，必须拆开。 |
| 46 | Southwest Priority (`chase-southwest-priority`) | 3／3 | 0 | 7 | P1 | 周年积分、年度资格点数、刷卡资格累积与登机／座位待遇分开；积分奖励不叫服务。 |
| 47 | United Explorer (`chase-united-explorer`) | 4／4 | 0 | 5 | P2 | 实际 United Club 通行证沿用券；行李／登机归出行，机上折扣归优惠；不同资格要可见。 |
| 48 | United Quest (`chase-united-quest`) | 3／3 | 0 | 5 | P2 | 行李、登机、机上折扣、里程票待遇分别归类；现有目录数量不能证明已列全卡福利。 |
| 49 | World of Hyatt (`chase-hyatt`) | 4／4 | 3 | 3 | P3 | 年度 5 定级晚同时在 goals 与 perks；一个对象两种展示，消费房券与周年房券统一到券。 |
| 50 | AAdvantage Executive (`citi-aa-executive`) | 4／4 | 2 | 5 | P1 | LP 资格年进度与消费加倍资格分清；Admirals Club 归会员／出行，机上折扣归优惠。 |
| 51 | AAdvantage Platinum Select (`citi-aa-platinum`) | 0／0 | 1 | 5 | P1 | $20,000 与续卡只是获奖条件；收到的 $125 折扣凭证需要可用／到期管理，不能停在消费进度里。 |
| 52 | Costco Anywhere Visa (`citi-costco`) | 0／0 | 0 | 7 | P2 | 机上／出行服务与收费道路援助分开；赔偿上限是保障限额，不是剩余额度。 |
| 53 | Custom Cash (`citi-custom-cash`) | 0／0 | 0 | 1 | P3 | 当前只有 Citi Entertainment，按活动服务呈现，无需增加待办。 |
| 54 | Double Cash (`citi-double-cash`) | 0／0 | 0 | 1 | P3 | 当前只有 Citi Entertainment，按活动服务呈现，无需增加待办。 |
| 55 | Macy's Amex (`citi-macys-amex`) | 0／0 | 0 | 5 | P1 | Star Rewards、运费减免、生日优惠和 Star Pass、Amex Offers、限时 10x 混放；分会员／优惠券／活动／攒点。 |
| 56 | Strata Elite (`citi-strata-elite`) | 5／5 | 0 | 4 | P2 | 已发行 Admirals 通行证与 Priority Pass 会员区分；转点说明回用点；周期返还保留。 |
| 57 | Strata Premier (`citi-strata-premier`) | 1／1 | 0 | 5 | P2 | 转点说明回用点，酒店优惠保留；保险按现有内容归保障。 |
| 58 | Discover it (`discover-it-cash`) | 0／0 | 0 | 1 | P3 | 只有外汇手续费说明，归费用；攒点上限或激活继续留在攒点模块。 |
| 59 | Discover it Miles (`discover-it-miles`) | 0／0 | 0 | 1 | P3 | 只有外汇手续费说明，归费用，不强加福利进度。 |
| 60 | Altitude Connect (`usbank-altitude-connect`) | 1／1 | 0 | 1 | P3 | 现有四年一次返还与费用可沿用，冷却状态按原规则保留。 |
| 61 | Altitude Go (`usbank-altitude-go`) | 0／0 | 0 | 1 | P3 | 目录只列费用说明；分类轻量处理，完整性另列，不依据记忆补项目。 |
| 62 | Altitude Reserve (`usbank-altitude-reserve`) | 2／2 | 0 | 3 | P2 | 有限次数 Priority Pass 需要待遇／次数的表达；年度旅行返还与保障保留，资格未核实不发默认次数。 |
| 63 | Cash+ (`usbank-cash-plus`) | 0／0 | 0 | 0 | P3 | 无福利条目；类别选择与上限留在攒点，不制造消费券。 |
| 64 | Smartly (`usbank-smartly`) | 0／0 | 0 | 0 | P3 | 无福利条目；返现条件留在攒点，空状态注明资料覆盖。 |
| 65 | Active Cash (`wf-active-cash`) | 0／0 | 0 | 1 | P3 | 手机保障归保障，付账单是触发条件，不当作月度返还。 |
| 66 | Autograph (`wf-autograph`) | 0／0 | 0 | 13 | P1 | perk:0 与 perk:2 重复同一手机保障；perk:12 兑换回用点；酒店待遇、定向 Deals、事件及收费援助分开。 |
| 67 | Autograph Journey (`wf-autograph-journey`) | 0／0 | 0 | 3 | P3 | 现有保障和费用沿用；付款条件与保额不当可用额度。 |
| 68 | Micro Center Insider (`micro-center-insider`) | 0／0 | 0 | 1 | P2 | 门店付款／网购不支持是使用限制，回基础资料和刷卡商家判断，不属于一项福利。 |
