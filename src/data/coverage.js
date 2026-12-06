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

// L 留着给写 note 用（暂不追踪的项目要说明为什么）
void L;

/** @type {Readonly<Record<string, Coverage>>} */
export const COVERAGE = Object.freeze({
});
