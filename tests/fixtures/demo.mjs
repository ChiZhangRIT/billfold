// 编的演示数据：截图（swift tools/snapshot.swift 输出.png --state tests/fixtures/demo-state.json）和测试用，以 2026-12-03 为「今天」。
// 十来张卡（5/24 的各种情况：计入的、AU、商业卡、已出的、关了但还算的；刚开卡消费中、开卡奖励过了截止、资料库里没有的商店卡、几张关了的老卡）、
// 几笔福利（Marriott Brilliant 的每月餐饮额度、Global Entry、房券）、九个账户（每种状态、开户奖励在等的、快到 / 刚到安全关户的、已关户的）、几个提醒。
// 尾号、日期、笔记、商店名全是编的，用的产品也和作者自己持有的无关：这个仓库是公开的，真实的账户、卡号、日期、持有哪些卡都不能进来。
// 直接运行（node tests/fixtures/demo.mjs）把结果写进 demo-state.json；tests/overview.test.mjs 查它是不是最新的。
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { normalizeState } from '../../src/core/store.js';

/** 演示数据的「今天」 */
export const DEMO_DAY = '2026-12-03';
/** 记录的时间戳：编的、固定的（每次生成的文件一样） */
const T0 = 1793491200000;                      // 2026-11-01T00:00:00Z

/**
 * 编的资料库：测试里 useCatalog(demoCatalog) 换上，id 和演示数据里的一样。年费、卡种、卡面是测试要用的，
 * 不跟真实资料走（别的 agent、每月核对会改真实资料，测试不该跟着坏）
 */
const P = (id, issuer, short, more = {}) => ({
  id, issuer, name: short + ' Card', short, network: 'visa', kind: 'personal', fee: 0, program: 'cash', face: ['#445566', '#223344'],
  earn: [{ rate: 1, cats: ['other'] }], benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...more,
});
export const demoCatalog = Object.freeze([
  P('amex-marriott-brilliant', 'amex', 'Marriott Brilliant', { fee: 550, network: 'amex', program: 'marriott', face: ['#2f3d56', '#151d2c'] }),
  P('amex-blue-cash-everyday', 'amex', 'Blue Cash Everyday', { network: 'amex', program: 'cash' }),
  P('amex-delta-platinum', 'amex', 'Delta Platinum', { fee: 325, network: 'amex', program: 'delta', face: ['#8a8f99', '#5c616b'] }),
  P('chase-aeroplan', 'chase', 'Aeroplan', { fee: 95, program: 'aeroplan' }),
  P('chase-freedom-flex', 'chase', 'Freedom Flex', { program: 'ur' }),
  P('chase-ink-preferred', 'chase', 'Ink Business Preferred', { kind: 'business', program: 'ur' }),
  P('chase-hyatt', 'chase', 'World of Hyatt', { fee: 95, program: 'hyatt' }),
  P('citi-double-cash', 'citi', 'Double Cash', { program: 'cash' }),
  P('wf-active-cash', 'wf', 'Active Cash', { program: 'wf' }),
  P('capone-quicksilver', 'capone', 'Quicksilver', { network: 'mastercard', program: 'cash', face: ['#c9ccd1', '#9aa0a8'] }),
  // 只有测试用：会上个人信用报告的商业卡（report524）；Bank of America 的一张（自己写「Bank of America」的卡认得出是哪家）
  P('test-biz-report', 'capone', 'Spark Report', { kind: 'business', report524: true, program: 'c1' }),
  P('test-boa-cash', 'boa', 'Cash Rewards', { program: 'boa' }),
]);

let t = 0;
/** 一条记录的时间：按写的顺序一条比一条晚一秒 */
const at = () => { const x = T0 + (t += 1000); return { createdAt: x, updatedAt: x }; };
// v2 的样子：到账是 paid（'yes' 到了、'no' 明确还没到、'' 不知道）；期限是 months 或 days（照条款的单位）；terms 是条件原文
const sub = (s = {}) => ({ offer: '', terms: '', spend: null, months: null, days: null, basis: '', by: '', spent: null, paid: '', got: '', ...s });
const bonus = (b = {}) => ({ amount: null, req: '', terms: '', months: null, days: null, basis: '', by: '', payBy: '', payDays: null, paid: '', got: '', ...b });

/** 编的一份整理过的 state（store.js 的 normalizeState），以 DEMO_DAY 为今天 */
export function demoState() {
  t = 0;
  const card = (id, f) => [id, { id, ...at(), product: '', name: '', issuer: '', ending: '', status: 'active', openDate: '', closeDate: '', fee: null, business: null,
    count524: null, au: false, auNote: '', anniv: '', boost: null, sub: sub(), notes: '', hidden: [], extra: [], reminders: [], changes: [], src: null, check: [], hintsOff: [], opt: {}, ...f }];
  const cards = Object.fromEntries([
    // 计入 5/24（2027-01-09 出坑：从那天起降到 4 张）；年费 37 天后扣；有一个 25 天后的提醒
    // 从 Notion 导入的（编的一行原文）：卡片页最下面「Notion 原文」能看
    card('c_demo_brilliant', { product: 'amex-marriott-brilliant', ending: '1008', openDate: '2025-01-09',
      sub: sub({ offer: '100k Marriott Bonvoy Points', terms: '100k Marriott Bonvoy Points (要求: Spend $6000 in first 6 months)', spend: 6000, months: 6, spent: 6000, paid: 'yes', got: '2025-04-02' }),
      notes: '每个月的餐饮额度记得用；周年房券别忘了在一年内用掉。',
      src: { from: 'notion', file: 'Credit Cards.csv', line: 2, row: { 'Card Name': 'Marriott Bonvoy Brilliant American Express Card (...1008)', Bank: 'American Express',
        Status: '正常持卡', 'Open Date': 'January 9, 2025', 'Close Date': '', 'Annual Fee ($)': '550', 'Chase 5/24': '🔴 计入 5/24',
        'Bonus & Requirements': '100k Marriott Bonvoy Points (要求: Spend $6000 in first 6 months)', 'Strategy & Notes': '每个月的餐饮额度记得用；周年房券别忘了在一年内用掉。' } },
      reminders: [{ key: 'r_demo_retention', date: '2026-12-28', text: '年费扣之前打电话问挽留优惠', done: false }] }),
    // 很早以前的开卡奖励，没记到账没有：待确认（进「需要复核」，不催）
    card('c_demo_bce', { product: 'amex-blue-cash-everyday', ending: '2005', openDate: '2023-08-21', fee: 0,
      sub: sub({ offer: '$200 statement credit', spend: 2000, months: 6 }) }),
    // AU 副卡：系统计入 5/24，申卡时可以打 Recon
    card('c_demo_aeroplan_au', { product: 'chase-aeroplan', name: 'Aeroplan (AU)', ending: '4417', au: true, auNote: '家人的主卡', fee: 0, openDate: '2025-10-06',
      notes: '家人主卡下的附属卡，自己不付年费。' }),
    // 产品变更过：开卡日期还是原来那张的
    card('c_demo_flex', { product: 'chase-freedom-flex', ending: '9023', openDate: '2023-05-22', fee: 0,
      changes: [{ key: 'pc_demo_flex', date: '2024-12-01', from: '', fromName: 'Chase Freedom', note: '打电话转成 Freedom Flex' }] }),
    // 商业卡：不计入 5/24；开卡奖励过了截止 9 天还没到账（钱已经花够了）
    card('c_demo_ink', { product: 'chase-ink-preferred', business: true, ending: '6650', openDate: '2026-08-24',
      sub: sub({ offer: '90k points', spend: 8000, months: 3, spent: 8000, paid: 'no' }) }),
    // 刚开卡消费中：开卡奖励还差 $1,150，2027-01-20 截止
    card('c_demo_hyatt', { product: 'chase-hyatt', status: 'spending', ending: '3172', openDate: '2026-10-20',
      sub: sub({ offer: '30k Hyatt Points', terms: '30k Hyatt Points (要求: Spend $3,000 in first 3 months)', spend: 3000, months: 3, spent: 1850, paid: 'no' }),
      fee: 95, notes: '日常消费先刷这张，满 $3,000 再换回去。' }),
    card('c_demo_double', { product: 'citi-double-cash', ending: '6120', openDate: '2022-05-09', fee: 0 }),
    card('c_demo_active', { product: 'wf-active-cash', ending: '3391', openDate: '2025-01-15', fee: 0 }),
    card('c_demo_quicksilver', { product: 'capone-quicksilver', openDate: '2021-06-02', fee: 0 }),
    // 关了，但开卡不到 24 个月：照样计入 5/24
    card('c_demo_deltaplat', { product: 'amex-delta-platinum', status: 'closed', ending: '1004', openDate: '2025-02-17', closeDate: '2026-03-02', fee: 325,
      sub: sub({ offer: '60k SkyMiles', spend: 6000, months: 6, paid: 'yes', got: '2025-05-20' }), notes: '第二年年费扣之前关掉了。' }),
    // 资料库里没有的商店卡：自己填的名字、发卡行，自己加的福利
    // 开卡奖励的条件写的是从第一笔消费起算：不估截止日，概览说「截止日待填」
    card('c_demo_store', { name: 'Maple & Pine Store Card', issuer: 'Synchrony', ending: '7788', openDate: '2026-06-12', fee: 0,
      sub: sub({ offer: '$50 statement credit', terms: '$50 statement credit (要求: Spend $300 within 180 days of first purchase)', spend: 300, days: 180, basis: 'unclear', paid: 'no' }),
      extra: [
        { key: 'x_demo_bday', name: '生日月优惠券', value: 10, count: null, period: 'year', note: '每年生日那个月发一张' },
        { key: 'x_demo_ship', name: '免运费券', value: null, count: 2, period: 'quarter', note: '' },
      ] }),
    // 几张关了的老卡（早就出了 5/24）
    card('c_demo_northwind', { name: 'Northwind Rewards Visa', issuer: 'Northwind Bank', ending: '5521', status: 'closed', openDate: '2018-03-05', closeDate: '2020-09-30', fee: 0 }),
    card('c_demo_harbor', { name: 'Harbor Miles Mastercard', issuer: 'Barclays', ending: '0417', status: 'closed', openDate: '2019-08-19', closeDate: '2021-11-02', fee: 89 }),
    // 最近删除里的一张
    card('c_demo_deleted', { name: 'Lakeside Cash Card', issuer: 'Lakeside Credit Union', ending: '3030', status: 'closed', openDate: '2017-04-11', closeDate: '2019-01-15',
      fee: 0, deleted: true, deletedAt: T0 + 500 }),
  ]);

  const account = (id, f) => [id, { id, ...at(), name: '', bank: '', ending: '', kind: 'checking', status: 'open', openDate: '', closeDate: '', apy: null, rateNote: '',
    safeDays: 180, bonus: bonus(), fee: '', notes: '', reminders: [], src: null, check: [], hintsOff: [], ...f }];
  const accounts = Object.fromEntries([
    // 等待奖励入账：达标截止 28 天后
    account('a_demo_chase_chk', { name: 'Total Checking', bank: 'Chase', ending: '7731', status: 'pending', openDate: '2026-10-02',
      bonus: bonus({ amount: 300, req: '开户 90 天内有一笔 $500 以上的直存', days: 90, payDays: 60, paid: 'no' }),
      fee: '每月 $15；有 $500 直存或者日均余额 $1,500 免', notes: '直存设好了，等奖励。' }),
    // 达标了、过了预计到账的日子还没到
    account('a_demo_chase_sav', { name: 'Chase Savings', bank: 'Chase', ending: '7745', kind: 'savings', openDate: '2026-10-02', apy: 0.01,
      bonus: bonus({ amount: 200, req: '存入 $15,000 新资金，保持 90 天', payBy: '2026-11-17', paid: 'no' }) }),
    // 没有奖励的储蓄账户；一个过了 6 天的提醒
    account('a_demo_ally_sav', { name: 'Online Savings', bank: 'Ally Bank', ending: '2290', kind: 'savings', openDate: '2023-04-12', apy: 3.6,
      reminders: [{ key: 'r_demo_rate', date: '2026-11-27', text: '看一下利率有没有降', done: false }, { key: 'r_demo_old', date: '2026-06-01', text: '改自动转账的日子', done: true }] }),
    // 奖励到账了，4 天后可以安全关户
    account('a_demo_citi_chk', { name: 'Regular Checking', bank: 'Citi', ending: '5108', openDate: '2026-06-10',
      bonus: bonus({ amount: 325, req: '存入 $5,000 新资金，保持 60 天', paid: 'yes', got: '2026-08-24' }), fee: '每月 $15；日均余额 $1,500 免' }),
    // 奖励到账了，10 天前就可以安全关户了
    account('a_demo_bmo_mm', { name: 'Premier Money Market', bank: 'BMO', ending: '8842', kind: 'mm', openDate: '2026-05-27', apy: 4.15,
      bonus: bonus({ amount: 400, req: '存入 $25,000 保持 90 天', paid: 'yes', got: '2026-07-30' }) }),
    account('a_demo_cap1_cd', { name: '12-Month CD', bank: 'Capital One', ending: '4410', kind: 'cd', openDate: '2026-02-14', apy: 4,
      reminders: [{ key: 'r_demo_cd', date: '2027-02-14', text: 'CD 到期：续存还是转走', done: false }] }),
    account('a_demo_fidelity', { name: 'Cash Management', bank: 'Fidelity', ending: '9917', kind: 'brokerage', openDate: '2022-09-01',
      rateNote: '闲钱自动放进货币基金（收益按基金算）' }),
    // 等待奖励入账，没写截止：「等入账」
    account('a_demo_sofi', { name: 'Checking & Savings', bank: 'SoFi', ending: '6003', status: 'pending', openDate: '2026-11-05',
      bonus: bonus({ amount: 200, req: '设好工资直存', paid: 'no' }) }),
    account('a_demo_wf_chk', { name: 'Everyday Checking', bank: 'Wells Fargo', ending: '0365', status: 'closed', openDate: '2024-01-08', closeDate: '2024-08-15',
      bonus: bonus({ amount: 300, req: '90 天内直存合计 $1,000', days: 90, paid: 'yes', got: '2024-03-22' }), notes: '奖励到了以后又放了几个月才关。' }),
    // 正常持有、写了奖励、没记到账没有：待确认（不当成到账，也不进待办，在「需要复核」里）
    account('a_demo_river', { name: 'Smart Checking', bank: 'River Bank', ending: '2468', openDate: '2026-08-23',
      bonus: bonus({ amount: 500, req: '要求：开户 90 天内直存合计 $1,000', terms: '$500 (要求: 开户90天内直存合计 $1,000)', days: 90 }),
      fee: '每月 $10；直存 $500 或余额 $500 免', notes: '直存设好了。' }),
  ]);

  const use = (id, cardId, benefit, date, amount, note = '') => [id, { id, ...at(), card: cardId, benefit, date, amount, note }];
  const usage = Object.fromEntries([
    use('u_demo_01', 'c_demo_brilliant', 'dining', '2026-12-01', 10, '周末的早午餐'),
    use('u_demo_02', 'c_demo_brilliant', 'dining', '2026-11-08', 25, '餐厅'),
    use('u_demo_03', 'c_demo_brilliant', 'dining', '2026-10-14', 25),
    use('u_demo_04', 'c_demo_brilliant', 'dining', '2026-09-07', 18.5, '外卖'),
    use('u_demo_05', 'c_demo_brilliant', 'ge', '2026-02-20', 120, 'Global Entry 续期'),
    use('u_demo_06', 'c_demo_brilliant', 'fna', '2026-04-10', 1, '周年房券'),
    use('u_demo_07', 'c_demo_store', 'x_demo_bday', '2026-07-03', 10),
  ]);

  return normalizeState({ app: 'billfold', v: 2, data: { cards, accounts, usage }, settings: { 'cpp.marriott': 0.45 }, settingsAt: { 'cpp.marriott': T0 + 600 } });
}

/** demo-state.json 的内容（截图工具 --state 用的 { app, v, data, settings, settingsAt }） */
export const demoStateText = () => JSON.stringify(demoState(), null, 1) + '\n';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(new URL('./demo-state.json', import.meta.url), demoStateText());
  console.log('写好了 tests/fixtures/demo-state.json');
}
